-- ============================================================================
-- Etapa 3 — Suprimentos (schema "obras")
-- Compras, cotações, aprovações, pedidos, entregas e consumo de material.
-- ============================================================================
-- NÃO APLICAR AINDA. SQL para revisão (regra: commitar primeiro, sem aplicar,
-- e esperar o aviso). Tudo no schema "obras"; nada no public. Aditivo — não
-- altera fazenda, Etapa 1 nem Etapa 2. Reutiliza helpers:
--   obras.has_obras(), obras.is_admin(), obras.is_member(uuid),
--   obras.pode_editar_orcamento(uuid), obras.fn_audit().
--
-- Fluxo:
--   requisição          purchase_requests  + purchase_request_items
--     -> cotações        quotes             + quote_items   (>= 3 p/ escolher)
--     -> aprovação       quotes.status='escolhida'   (SÓ admin, com comentário)
--     -> pedido          purchase_orders    + purchase_order_items
--     -> entrega         deliveries         + delivery_items
--     -> consumo         material_consumptions
--
-- Correções da seção 6 da especificação (todas abaixo):
--  (1) Pedido exige cotação 'escolhida', da mesma obra e do mesmo fornecedor.
--  (2) Cotação decidida: itens imutáveis e não apagáveis. Pedido emitido:
--      quantidade/preço dos itens não mudam; correção = cancelar com motivo
--      obrigatório e emitir outro.
--  (3) budget_item_id NOT NULL em request_items, quote_items, order_items e
--      delivery_items.
--  (4) Cotação com marca/especificação por item; desconto e valor_final na
--      cotação (itens + frete − desconto), calculados no banco por trigger.
--  (5) Escolher cotação exige >= 3 cotações na requisição; se a escolhida não
--      tiver o menor valor_final, justificativa obrigatória (gravada).
--  (6) Decisão grava usuário, data/hora, decisão (status) E comentário.
--  (7) v_budget_item_quant: cotado = quantidade da cotação ESCOLHIDA (nunca
--      soma concorrentes); contratado = 0 até a Etapa 4 (contratos).
--  (8) material_consumptions.purchase_order_item_id (de qual pedido saiu o
--      material) para a Etapa 6 calcular o realizado pelo custo do pedido.
--
-- Views com security_invoker = true: o RLS do usuário vale por obra.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Requisição de compra — "o que a obra precisa comprar"
-- ----------------------------------------------------------------------------
create table obras.purchase_requests (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references obras.projects(id) on delete cascade,
  numero      int  not null default 1,
  titulo      text not null,
  status      text not null default 'aberta'
                check (status in ('aberta','cotando','fechada','cancelada')),
  prioridade  text not null default 'normal'
                check (prioridade in ('baixa','normal','alta','urgente')),
  prazo_desejado date,
  solicitante uuid references auth.users(id) on delete set null,
  observacoes text,
  is_demo     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (project_id, numero)
);
create index on obras.purchase_requests (project_id);

create table obras.purchase_request_items (
  id             uuid primary key default gen_random_uuid(),
  request_id     uuid not null references obras.purchase_requests(id) on delete cascade,
  project_id     uuid not null references obras.projects(id) on delete cascade,
  -- (3) item do orçamento obrigatório
  budget_item_id uuid not null references obras.budget_items(id) on delete restrict,
  descricao      text not null,
  unidade        text,
  quantidade     numeric(16,4) not null default 0 check (quantidade >= 0),
  observacoes    text,
  created_at     timestamptz not null default now()
);
create index on obras.purchase_request_items (request_id);
create index on obras.purchase_request_items (project_id);
create index on obras.purchase_request_items (budget_item_id);

-- ----------------------------------------------------------------------------
-- 2. Cotação — "fornecedor X cotou esta requisição"
--    (4) desconto + valor_final (itens_total + frete − desconto), mantidos por
--        trigger. (5) justificativa_escolha. (6) decisao_comentario.
-- ----------------------------------------------------------------------------
create table obras.quotes (
  id                   uuid primary key default gen_random_uuid(),
  project_id           uuid not null references obras.projects(id) on delete cascade,
  request_id           uuid not null references obras.purchase_requests(id) on delete cascade,
  supplier_id          uuid not null references obras.suppliers(id) on delete restrict,
  status               text not null default 'pendente'
                         check (status in ('pendente','escolhida','recusada')),
  validade             date,
  prazo_entrega_dias   int,
  condicoes_pagamento  text,
  frete                numeric(18,2) not null default 0,
  desconto             numeric(18,2) not null default 0 check (desconto >= 0),
  itens_total          numeric(18,2) not null default 0,  -- mantido por trigger
  valor_final          numeric(18,2) not null default 0,  -- itens_total + frete − desconto
  observacoes          text,
  justificativa_escolha text,                              -- (5) quando não é o menor
  decisao_comentario   text,                               -- (6) comentário da decisão
  aprovado_por         uuid references auth.users(id) on delete set null,
  aprovado_em          timestamptz,
  is_demo              boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index on obras.quotes (project_id);
create index on obras.quotes (request_id);
create index on obras.quotes (supplier_id);

create table obras.quote_items (
  id              uuid primary key default gen_random_uuid(),
  quote_id        uuid not null references obras.quotes(id) on delete cascade,
  request_item_id uuid references obras.purchase_request_items(id) on delete set null,
  project_id      uuid not null references obras.projects(id) on delete cascade,
  -- (3) item do orçamento obrigatório
  budget_item_id  uuid not null references obras.budget_items(id) on delete restrict,
  descricao       text not null,
  marca           text,                                    -- (4) marca
  especificacao   text,                                    -- (4) especificação
  unidade         text,
  quantidade      numeric(16,4) not null default 0 check (quantidade >= 0),
  preco_unitario  numeric(16,4) not null default 0 check (preco_unitario >= 0),
  total           numeric(18,2) generated always as
                    (round(coalesce(quantidade,0) * coalesce(preco_unitario,0), 2)) stored,
  created_at      timestamptz not null default now()
);
create index on obras.quote_items (quote_id);
create index on obras.quote_items (project_id);
create index on obras.quote_items (budget_item_id);

-- ----------------------------------------------------------------------------
-- 3. Pedido de compra — emitido ao fornecedor da cotação escolhida
--    (1) exige cotação escolhida, mesma obra e mesmo fornecedor (trigger).
--    (2) nasce 'rascunho' (itens editáveis); 'emitido' trava itens; correção =
--        'cancelado' com motivo obrigatório e novo pedido.
-- ----------------------------------------------------------------------------
create table obras.purchase_orders (
  id                   uuid primary key default gen_random_uuid(),
  project_id           uuid not null references obras.projects(id) on delete cascade,
  quote_id             uuid not null references obras.quotes(id) on delete restrict,
  supplier_id          uuid not null references obras.suppliers(id) on delete restrict,
  numero               int  not null default 1,
  status               text not null default 'rascunho'
                         check (status in ('rascunho','emitido','recebido_parcial','recebido','cancelado')),
  condicoes_pagamento  text,
  prazo_entrega        date,
  frete                numeric(18,2) not null default 0,
  motivo_cancelamento  text,                               -- (2) obrigatório se cancelado
  emitido_por          uuid references auth.users(id) on delete set null,
  observacoes          text,
  is_demo              boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (project_id, numero)
);
create index on obras.purchase_orders (project_id);
create index on obras.purchase_orders (quote_id);
create index on obras.purchase_orders (supplier_id);

create table obras.purchase_order_items (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references obras.purchase_orders(id) on delete cascade,
  project_id     uuid not null references obras.projects(id) on delete cascade,
  -- (3) item do orçamento obrigatório
  budget_item_id uuid not null references obras.budget_items(id) on delete restrict,
  quote_item_id  uuid references obras.quote_items(id) on delete set null,
  descricao      text not null,
  unidade        text,
  quantidade     numeric(16,4) not null default 0 check (quantidade >= 0),
  preco_unitario numeric(16,4) not null default 0 check (preco_unitario >= 0),
  total          numeric(18,2) generated always as
                   (round(coalesce(quantidade,0) * coalesce(preco_unitario,0), 2)) stored,
  created_at     timestamptz not null default now()
);
create index on obras.purchase_order_items (order_id);
create index on obras.purchase_order_items (project_id);
create index on obras.purchase_order_items (budget_item_id);

-- ----------------------------------------------------------------------------
-- 4. Entrega / recebimento — baixa física do que chegou de um pedido
--    Sem DELETE: correção = novo recebimento com quantidade de estorno.
-- ----------------------------------------------------------------------------
create table obras.deliveries (
  id                uuid primary key default gen_random_uuid(),
  project_id        uuid not null references obras.projects(id) on delete cascade,
  purchase_order_id uuid not null references obras.purchase_orders(id) on delete cascade,
  data_recebimento  date not null default current_date,
  nota_fiscal       text,
  status            text not null default 'completa'
                      check (status in ('parcial','completa')),
  recebido_por      uuid references auth.users(id) on delete set null,
  observacoes       text,
  is_demo           boolean not null default false,
  created_at        timestamptz not null default now()
);
create index on obras.deliveries (project_id);
create index on obras.deliveries (purchase_order_id);

create table obras.delivery_items (
  id                     uuid primary key default gen_random_uuid(),
  delivery_id            uuid not null references obras.deliveries(id) on delete cascade,
  purchase_order_item_id uuid references obras.purchase_order_items(id) on delete set null,
  project_id             uuid not null references obras.projects(id) on delete cascade,
  -- (3) item do orçamento obrigatório
  budget_item_id         uuid not null references obras.budget_items(id) on delete restrict,
  descricao              text not null,
  unidade                text,
  quantidade             numeric(16,4) not null check (quantidade <> 0), -- negativo = estorno
  created_at             timestamptz not null default now()
);
create index on obras.delivery_items (delivery_id);
create index on obras.delivery_items (project_id);
create index on obras.delivery_items (budget_item_id);

-- ----------------------------------------------------------------------------
-- 5. Consumo de material — baixa do material efetivamente usado na obra
--    (8) purchase_order_item_id: de qual pedido saiu (Etapa 6 usa o custo do
--        pedido para o realizado). Sem DELETE: correção = estorno negativo.
-- ----------------------------------------------------------------------------
create table obras.material_consumptions (
  id                     uuid primary key default gen_random_uuid(),
  project_id             uuid not null references obras.projects(id) on delete cascade,
  budget_item_id         uuid not null references obras.budget_items(id) on delete restrict,
  purchase_order_item_id uuid references obras.purchase_order_items(id) on delete set null,
  descricao              text,
  unidade                text,
  quantidade             numeric(16,4) not null check (quantidade <> 0), -- negativo = estorno
  data_consumo           date not null default current_date,
  responsavel            uuid references auth.users(id) on delete set null,
  observacoes            text,
  is_demo                boolean not null default false,
  created_at             timestamptz not null default now()
);
create index on obras.material_consumptions (project_id);
create index on obras.material_consumptions (budget_item_id);
create index on obras.material_consumptions (purchase_order_item_id);

-- ----------------------------------------------------------------------------
-- 6. GUARDAS (regras no banco) — triggers
-- ----------------------------------------------------------------------------

-- 6.1 Cotação (valor_final + decisão):
--     - recalcula valor_final = itens_total + frete − desconto;
--     - decidida não muda de situação nem de valores;
--     - escolher/recusar: só admin/diretor; (6) exige comentário; grava
--       aprovado_por/aprovado_em;
--     - (5) escolher exige >= 3 cotações na requisição e, se não for o menor
--       valor_final, justificativa_escolha obrigatória;
--     - apagar só enquanto 'pendente'.
create or replace function obras.fn_guard_quote() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
declare v_count int; v_min numeric;
begin
  if tg_op = 'DELETE' then
    if old.status <> 'pendente' then
      raise exception 'Cotação já decidida (%) não pode ser apagada.', old.status;
    end if;
    return old;
  end if;

  -- (4) valor_final sempre coerente (itens_total é mantido por fn_quote_recalc)
  new.valor_final := coalesce(new.itens_total,0) + coalesce(new.frete,0) - coalesce(new.desconto,0);

  -- decidida é imutável (situação e valores)
  if tg_op = 'UPDATE' and old.status <> 'pendente' then
    if new.status is distinct from old.status then
      raise exception 'Cotação já decidida (%) não muda de situação.', old.status;
    end if;
    if new.itens_total is distinct from old.itens_total
       or new.frete    is distinct from old.frete
       or new.desconto is distinct from old.desconto then
      raise exception 'Cotação já decidida (%): valores não podem ser alterados.', old.status;
    end if;
  end if;

  -- decisão (escolher ou recusar)
  if new.status <> 'pendente' and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    if auth.uid() is not null and not obras.is_admin() then
      raise exception 'Só administrador ou diretor escolhe ou recusa a cotação.';
    end if;
    if coalesce(btrim(new.decisao_comentario), '') = '' then       -- (6)
      raise exception 'A decisão da cotação exige um comentário.';
    end if;
    if new.status = 'escolhida' then                                -- (5)
      select count(*) into v_count from obras.quotes where request_id = new.request_id;
      if v_count < 3 then
        raise exception 'Escolher a cotação exige pelo menos 3 cotações na requisição (há %).', v_count;
      end if;
      select min(valor_final) into v_min from obras.quotes
        where request_id = new.request_id and id <> new.id;
      v_min := least(coalesce(v_min, new.valor_final), new.valor_final);
      if new.valor_final > v_min and coalesce(btrim(new.justificativa_escolha), '') = '' then
        raise exception 'A cotação escolhida não tem o menor valor final; justificativa obrigatória.';
      end if;
    end if;
    new.aprovado_por := coalesce(new.aprovado_por, auth.uid());
    new.aprovado_em  := coalesce(new.aprovado_em, now());
  end if;

  return new;
end $$;

-- 6.2 Itens da cotação (recalcula a cotação-pai).
create or replace function obras.fn_quote_recalc() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
declare v_qid uuid := coalesce(new.quote_id, old.quote_id); v_soma numeric;
begin
  select coalesce(sum(total), 0) into v_soma from obras.quote_items where quote_id = v_qid;
  update obras.quotes q
     set itens_total = v_soma,
         valor_final = v_soma + coalesce(q.frete,0) - coalesce(q.desconto,0),
         updated_at  = now()
   where q.id = v_qid;
  return null;
end $$;

-- 6.3 (2) Itens da cotação são imutáveis/não apagáveis depois de decidida.
create or replace function obras.fn_guard_quote_items() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
declare v_status text;
begin
  select status into v_status from obras.quotes where id = coalesce(new.quote_id, old.quote_id);
  if v_status is distinct from 'pendente' then
    raise exception 'Cotação já decidida: itens não podem ser alterados nem apagados.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- 6.4 (1) Pedido exige cotação escolhida, mesma obra e mesmo fornecedor;
--     cancelar exige motivo; cancelado é imutável; pedido não é apagado.
create or replace function obras.fn_guard_purchase_order() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
declare q record;
begin
  if tg_op = 'DELETE' then
    raise exception 'Pedido não pode ser apagado. Correção = cancelamento com motivo.';
  end if;

  select status, project_id, supplier_id into q from obras.quotes where id = new.quote_id;
  if q.status is distinct from 'escolhida' then
    raise exception 'O pedido exige uma cotação com status escolhida.';
  end if;
  if q.project_id is distinct from new.project_id then
    raise exception 'A cotação do pedido pertence a outra obra.';
  end if;
  if new.supplier_id is distinct from q.supplier_id then
    raise exception 'O fornecedor do pedido deve ser o mesmo da cotação escolhida.';
  end if;

  if tg_op = 'UPDATE' and old.status = 'cancelado' then
    raise exception 'Pedido cancelado é imutável.';
  end if;
  if new.status = 'cancelado' and coalesce(btrim(new.motivo_cancelamento), '') = '' then
    raise exception 'Cancelar o pedido exige motivo.';
  end if;

  return new;
end $$;

-- 6.5 (2) Itens do pedido: livres enquanto 'rascunho'; após emitido, quantidade
--     e preço não mudam, não entram novos nem são apagados (cancele e emita outro).
create or replace function obras.fn_guard_order_items() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
declare v_status text;
begin
  select status into v_status from obras.purchase_orders where id = coalesce(new.order_id, old.order_id);
  if v_status = 'rascunho' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'INSERT' then
    raise exception 'Pedido já emitido não recebe novos itens. Cancele e emita outro.';
  elsif tg_op = 'DELETE' then
    raise exception 'Pedido já emitido: item não pode ser apagado. Cancele e emita outro.';
  else
    if new.quantidade is distinct from old.quantidade
       or new.preco_unitario is distinct from old.preco_unitario then
      raise exception 'Pedido já emitido: quantidade e preço não mudam. Cancele e emita outro.';
    end if;
  end if;
  return new;
end $$;

-- 6.6 Compromissos sem edição destrutiva (entrega/consumo): não apaga.
create or replace function obras.fn_guard_no_delete() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
begin
  raise exception 'Registro de % não pode ser apagado. Correção = estorno com quantidade negativa.', tg_table_name;
end $$;

create trigger trg_guard_quotes         before insert or update or delete on obras.quotes                for each row execute function obras.fn_guard_quote();
create trigger trg_quote_recalc         after  insert or update or delete on obras.quote_items           for each row execute function obras.fn_quote_recalc();
create trigger trg_guard_quote_items    before insert or update or delete on obras.quote_items           for each row execute function obras.fn_guard_quote_items();
create trigger trg_guard_orders         before insert or update or delete on obras.purchase_orders       for each row execute function obras.fn_guard_purchase_order();
create trigger trg_guard_order_items    before insert or update or delete on obras.purchase_order_items  for each row execute function obras.fn_guard_order_items();
create trigger trg_guard_deliveries     before delete                     on obras.deliveries            for each row execute function obras.fn_guard_no_delete();
create trigger trg_guard_delivery_items before delete                     on obras.delivery_items        for each row execute function obras.fn_guard_no_delete();
create trigger trg_guard_consumptions   before delete                     on obras.material_consumptions for each row execute function obras.fn_guard_no_delete();

-- ----------------------------------------------------------------------------
-- 7. Auditoria (reutiliza obras.fn_audit da Etapa 1)
-- ----------------------------------------------------------------------------
create trigger trg_audit_purchase_requests      after insert or update or delete on obras.purchase_requests      for each row execute function obras.fn_audit();
create trigger trg_audit_purchase_request_items after insert or update or delete on obras.purchase_request_items for each row execute function obras.fn_audit();
create trigger trg_audit_quotes                 after insert or update or delete on obras.quotes                 for each row execute function obras.fn_audit();
create trigger trg_audit_quote_items            after insert or update or delete on obras.quote_items            for each row execute function obras.fn_audit();
create trigger trg_audit_purchase_orders        after insert or update or delete on obras.purchase_orders        for each row execute function obras.fn_audit();
create trigger trg_audit_purchase_order_items   after insert or update or delete on obras.purchase_order_items   for each row execute function obras.fn_audit();
create trigger trg_audit_deliveries             after insert or update or delete on obras.deliveries             for each row execute function obras.fn_audit();
create trigger trg_audit_delivery_items         after insert or update or delete on obras.delivery_items         for each row execute function obras.fn_audit();
create trigger trg_audit_material_consumptions  after insert or update or delete on obras.material_consumptions  for each row execute function obras.fn_audit();

-- ----------------------------------------------------------------------------
-- 8. Quantitativos por item — REESCREVE a view "zerada" da Etapa 2.
--    (7) cotado = Σ quantidade da cotação ESCOLHIDA (nunca soma concorrentes);
--        contratado = 0 até a Etapa 4 (contratos).
--    comprado   = Σ itens de pedidos emitidos (não rascunho, não cancelado)
--    recebido   = Σ delivery_items (líquido de estornos)
--    utilizado  = Σ material_consumptions (líquido de estornos)
--    restante   = previsto − utilizado
-- ----------------------------------------------------------------------------
create or replace view obras.v_budget_item_quant
  with (security_invoker = true) as
with cotado as (
  select qi.budget_item_id, sum(qi.quantidade) as q
  from obras.quote_items qi
  join obras.quotes qt on qt.id = qi.quote_id
  where qt.status = 'escolhida'
  group by qi.budget_item_id
), comprado as (
  select poi.budget_item_id, sum(poi.quantidade) as q
  from obras.purchase_order_items poi
  join obras.purchase_orders po on po.id = poi.order_id
  where po.status in ('emitido','recebido_parcial','recebido')
  group by poi.budget_item_id
), recebido as (
  select di.budget_item_id, sum(di.quantidade) as q
  from obras.delivery_items di
  group by di.budget_item_id
), utilizado as (
  select mc.budget_item_id, sum(mc.quantidade) as q
  from obras.material_consumptions mc
  group by mc.budget_item_id
)
select
  bi.id,
  bi.project_id,
  coalesce(bi.quantidade, 0) as previsto,
  coalesce((select q from cotado    where cotado.budget_item_id    = bi.id), 0) as cotado,
  0::numeric                                                                     as contratado,
  coalesce((select q from comprado  where comprado.budget_item_id  = bi.id), 0) as comprado,
  coalesce((select q from recebido  where recebido.budget_item_id  = bi.id), 0) as recebido,
  coalesce((select q from utilizado where utilizado.budget_item_id = bi.id), 0) as utilizado,
  coalesce(bi.quantidade, 0)
    - coalesce((select q from utilizado where utilizado.budget_item_id = bi.id), 0) as restante
from obras.budget_items bi;

-- ----------------------------------------------------------------------------
-- 9. RLS
--    Leitura: usuário do módulo + membro da obra (obras.is_member).
--    Escrita: obras.pode_editar_orcamento (admin OU eng/arq da obra).
--    As regras finas (sem delete, imutabilidade, aprovação só-admin) ficam nos
--    guards acima; as políticas abrem a escrita a quem edita a obra.
-- ----------------------------------------------------------------------------
alter table obras.purchase_requests      enable row level security;
alter table obras.purchase_request_items enable row level security;
alter table obras.quotes                 enable row level security;
alter table obras.quote_items            enable row level security;
alter table obras.purchase_orders        enable row level security;
alter table obras.purchase_order_items   enable row level security;
alter table obras.deliveries             enable row level security;
alter table obras.delivery_items         enable row level security;
alter table obras.material_consumptions  enable row level security;

create policy pr_read  on obras.purchase_requests for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy pr_write on obras.purchase_requests for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy pri_read  on obras.purchase_request_items for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy pri_write on obras.purchase_request_items for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy q_read  on obras.quotes for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy q_write on obras.quotes for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy qi_read  on obras.quote_items for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy qi_write on obras.quote_items for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy po_read  on obras.purchase_orders for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy po_write on obras.purchase_orders for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy poi_read  on obras.purchase_order_items for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy poi_write on obras.purchase_order_items for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy del_read  on obras.deliveries for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy del_write on obras.deliveries for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy deli_read  on obras.delivery_items for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy deli_write on obras.delivery_items for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy mc_read  on obras.material_consumptions for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy mc_write on obras.material_consumptions for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

commit;

-- ============================================================================
-- NOTAS
-- - Aprovação de compra = escolher a cotação (quotes.status='escolhida'): só
--   admin/diretor, com comentário (6), >= 3 cotações e justificativa se não for
--   o menor valor_final (5); grava aprovado_por/aprovado_em.
-- - "Nada financeiro é apagado": pedido corrige por 'cancelado' + motivo e novo
--   pedido (2); entrega e consumo corrigem por estorno (quantidade negativa).
-- - valor_final e itens_total da cotação são mantidos pelo banco (fn_quote_recalc
--   + fn_guard_quote); o app só lê (4).
-- - v_budget_item_quant alimenta a tela de orçamento: cotado = cotação escolhida,
--   contratado = 0 (Etapa 4), comprado/recebido/utilizado reais (7).
-- - material_consumptions.purchase_order_item_id liga o consumo ao pedido de
--   origem para o custo realizado da Etapa 6 (8).
-- ============================================================================
