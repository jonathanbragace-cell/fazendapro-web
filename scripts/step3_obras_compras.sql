-- ============================================================================
-- Etapa 3 — Suprimentos (schema "obras")
-- Compras, cotações, aprovações, pedidos, entregas e consumo de material.
-- ============================================================================
-- NÃO APLICAR AINDA. Este arquivo é o SQL da Etapa 3 para revisão (regra do
-- usuário: commitar o SQL primeiro, sem aplicar, e esperar o aviso).
--
-- Tudo no schema "obras". Nada no public. Aditivo — não altera fazenda, Etapa 1
-- nem Etapa 2. Reutiliza os helpers da Etapa 1/2:
--   obras.has_obras(), obras.is_admin(), obras.is_member(uuid),
--   obras.pode_editar_orcamento(uuid), obras.fn_audit().
--
-- Fluxo:
--   requisição (o que falta comprar)  purchase_requests  + _items
--        -> cotações por fornecedor   quotes             + quote_items
--        -> aprovação (escolher 1)    quotes.status='escolhida'  (SÓ admin)
--        -> pedido ao fornecedor      purchase_orders    + _items
--        -> entrega / recebimento     deliveries         + delivery_items
--        -> consumo na obra           material_consumptions
--
-- Regras financeiras (iguais à Etapa 2):
--   - Aprovar/recusar cotação: só administrador/diretor (obras.is_admin()).
--   - Nada financeiro é apagado: pedido, entrega e consumo NÃO têm DELETE
--     (correção = cancelamento por status ou estorno com novo registro).
--   - Cotação só é apagável enquanto 'pendente'; decidida fica imutável.
--   - Views com security_invoker = true: o RLS do usuário vale por obra.
--
-- Views: v_budget_item_quant (criada "zerada" na Etapa 2) é REESCRITA aqui para
--   refletir cotado/contratado/comprado/recebido/utilizado reais, por item.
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
  budget_item_id uuid references obras.budget_items(id) on delete set null,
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
--    Aprovação = escolher a cotação (status 'escolhida'), só admin/diretor.
-- ----------------------------------------------------------------------------
create table obras.quotes (
  id                   uuid primary key default gen_random_uuid(),
  project_id           uuid not null references obras.projects(id) on delete cascade,
  request_id           uuid not null references obras.purchase_requests(id) on delete cascade,
  supplier_id          uuid references obras.suppliers(id) on delete set null,
  status               text not null default 'pendente'
                         check (status in ('pendente','escolhida','recusada')),
  validade             date,
  prazo_entrega_dias   int,
  condicoes_pagamento  text,
  frete                numeric(18,2) not null default 0,
  observacoes          text,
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
  budget_item_id  uuid references obras.budget_items(id) on delete set null,
  descricao       text not null,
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
--    Sem DELETE: correção = status 'cancelado'.
-- ----------------------------------------------------------------------------
create table obras.purchase_orders (
  id                   uuid primary key default gen_random_uuid(),
  project_id           uuid not null references obras.projects(id) on delete cascade,
  quote_id             uuid references obras.quotes(id) on delete set null,
  supplier_id          uuid references obras.suppliers(id) on delete set null,
  numero               int  not null default 1,
  status               text not null default 'emitido'
                         check (status in ('emitido','recebido_parcial','recebido','cancelado')),
  condicoes_pagamento  text,
  prazo_entrega        date,
  frete                numeric(18,2) not null default 0,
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
  budget_item_id uuid references obras.budget_items(id) on delete set null,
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
  budget_item_id         uuid references obras.budget_items(id) on delete set null,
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
--    Sem DELETE: correção = estorno com quantidade negativa.
-- ----------------------------------------------------------------------------
create table obras.material_consumptions (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references obras.projects(id) on delete cascade,
  budget_item_id uuid not null references obras.budget_items(id) on delete cascade,
  descricao      text,
  unidade        text,
  quantidade     numeric(16,4) not null check (quantidade <> 0), -- negativo = estorno
  data_consumo   date not null default current_date,
  responsavel    uuid references auth.users(id) on delete set null,
  observacoes    text,
  is_demo        boolean not null default false,
  created_at     timestamptz not null default now()
);
create index on obras.material_consumptions (project_id);
create index on obras.material_consumptions (budget_item_id);

-- ----------------------------------------------------------------------------
-- 6. GUARDAS (regras no banco) — triggers BEFORE
-- ----------------------------------------------------------------------------

-- 6.1 Cotação: não é apagada depois de decidida; decidida fica imutável; só
--     administrador/diretor escolhe ou recusa; grava aprovado_por/aprovado_em.
create or replace function obras.fn_guard_quote() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'pendente' then
      raise exception 'Cotação já decidida (%) não pode ser apagada.', old.status;
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.status <> 'pendente' and new.status <> old.status then
    raise exception 'Cotação já decidida (%) não muda de situação.', old.status;
  end if;
  if new.status <> 'pendente' and (tg_op = 'INSERT' or new.status <> old.status) then
    if auth.uid() is not null and not obras.is_admin() then
      raise exception 'Só administrador ou diretor escolhe ou recusa a cotação.';
    end if;
    new.aprovado_por := coalesce(new.aprovado_por, auth.uid());
    new.aprovado_em  := coalesce(new.aprovado_em, now());
  end if;
  return new;
end $$;

-- 6.2 Compromissos (pedido, entrega, consumo): não são apagados.
--     Correção = cancelamento por status (pedido) ou estorno negativo (entrega/consumo).
create or replace function obras.fn_guard_no_delete() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
begin
  raise exception 'Registro de % não pode ser apagado. Correção = cancelamento ou estorno.', tg_table_name;
end $$;

create trigger trg_guard_quotes            before insert or update or delete on obras.quotes                for each row execute function obras.fn_guard_quote();
create trigger trg_guard_purchase_orders   before delete                     on obras.purchase_orders       for each row execute function obras.fn_guard_no_delete();
create trigger trg_guard_order_items       before delete                     on obras.purchase_order_items  for each row execute function obras.fn_guard_no_delete();
create trigger trg_guard_deliveries        before delete                     on obras.deliveries            for each row execute function obras.fn_guard_no_delete();
create trigger trg_guard_delivery_items    before delete                     on obras.delivery_items        for each row execute function obras.fn_guard_no_delete();
create trigger trg_guard_consumptions      before delete                     on obras.material_consumptions for each row execute function obras.fn_guard_no_delete();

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
-- 8. Quantitativos por item (seção 4, item 5) — REESCREVE a view da Etapa 2.
--    Por budget_item (direto no item ou, p/ cotado, via request_item):
--      previsto   = quantidade orçada
--      cotado     = Σ quote_items de cotações 'pendente'
--      contratado = Σ quote_items de cotações 'escolhida'
--      comprado   = Σ purchase_order_items de pedidos não cancelados
--      recebido   = Σ delivery_items (líquido de estornos)
--      utilizado  = Σ material_consumptions (líquido de estornos)
--      restante   = previsto - utilizado
-- ----------------------------------------------------------------------------
create or replace view obras.v_budget_item_quant
  with (security_invoker = true) as
with cot as (  -- cotado/contratado via item do orçamento do quote_item (ou do request_item)
  select
    coalesce(qi.budget_item_id, pri.budget_item_id) as budget_item_id,
    q.status as quote_status,
    qi.quantidade
  from obras.quote_items qi
  join obras.quotes q on q.id = qi.quote_id
  left join obras.purchase_request_items pri on pri.id = qi.request_item_id
), comprado as (
  select poi.budget_item_id, sum(poi.quantidade) as q
  from obras.purchase_order_items poi
  join obras.purchase_orders po on po.id = poi.order_id
  where po.status <> 'cancelado'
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
  coalesce((select sum(c.quantidade) from cot c where c.budget_item_id = bi.id and c.quote_status = 'pendente'), 0)  as cotado,
  coalesce((select sum(c.quantidade) from cot c where c.budget_item_id = bi.id and c.quote_status = 'escolhida'), 0) as contratado,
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
--    Cotações e compromissos sem DELETE nas políticas (igual Etapa 2).
--    Aprovação de cotação (status) é garantida pelo guard fn_guard_quote.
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

-- Requisição e itens: ciclo de vida completo (incl. delete enquanto aberta) por quem edita.
create policy pr_read  on obras.purchase_requests for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy pr_write on obras.purchase_requests for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy pri_read  on obras.purchase_request_items for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy pri_write on obras.purchase_request_items for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

-- Cotação: INSERT + UPDATE + DELETE (o guard só deixa apagar enquanto pendente).
create policy q_read   on obras.quotes for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy q_write  on obras.quotes for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy qi_read  on obras.quote_items for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy qi_write on obras.quote_items for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

-- Pedido: sem DELETE (correção = cancelamento). INSERT + UPDATE.
create policy po_read   on obras.purchase_orders for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy po_insert on obras.purchase_orders for insert to authenticated
  with check (obras.pode_editar_orcamento(project_id));
create policy po_update on obras.purchase_orders for update to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy poi_read   on obras.purchase_order_items for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy poi_insert on obras.purchase_order_items for insert to authenticated
  with check (obras.pode_editar_orcamento(project_id));
create policy poi_update on obras.purchase_order_items for update to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

-- Entrega: sem DELETE (correção = estorno). INSERT + UPDATE.
create policy del_read   on obras.deliveries for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy del_insert on obras.deliveries for insert to authenticated
  with check (obras.pode_editar_orcamento(project_id));
create policy del_update on obras.deliveries for update to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy deli_read   on obras.delivery_items for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy deli_insert on obras.delivery_items for insert to authenticated
  with check (obras.pode_editar_orcamento(project_id));
create policy deli_update on obras.delivery_items for update to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

-- Consumo: sem DELETE (correção = estorno). INSERT + UPDATE.
create policy mc_read   on obras.material_consumptions for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy mc_insert on obras.material_consumptions for insert to authenticated
  with check (obras.pode_editar_orcamento(project_id));
create policy mc_update on obras.material_consumptions for update to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

commit;

-- ============================================================================
-- NOTAS
-- - "Nada financeiro é apagado": pedido/entrega/consumo não têm DELETE (guard
--   fn_guard_no_delete). Pedido corrige por status 'cancelado'; entrega e
--   consumo corrigem por lançamento de estorno (quantidade negativa).
-- - Aprovação de compra = escolher a cotação (quotes.status='escolhida'), só
--   administrador/diretor (guard fn_guard_quote grava aprovado_por/aprovado_em).
-- - v_budget_item_quant agora alimenta a tela de orçamento com cotado/contratado/
--   comprado/recebido/utilizado reais por item.
-- - Cliente (portal) e anexos de NF/documentos entram nas etapas seguintes.
-- ============================================================================
