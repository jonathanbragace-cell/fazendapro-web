-- ============================================================================
-- Etapa 4 — Contratos, aditivos e medições (schema "obras")
-- Seções 5 e 6 da especificação.
-- ============================================================================
-- NÃO APLICAR AINDA. SQL para revisão (regra: commitar primeiro, sem aplicar,
-- e esperar o aviso). Tudo no schema "obras"; nada no public. Aditivo — não
-- altera fazenda, Etapa 1, 2 nem 3. Reutiliza helpers:
--   obras.has_obras(), obras.is_admin(), obras.is_member(uuid),
--   obras.pode_editar_orcamento(uuid), obras.fn_audit().
--
-- Fluxo:
--   contrato            contracts         + contract_items
--     + aditivos         contract_amendments   (somam ao valor do contrato)
--   medição             measurements      + measurement_items
--     medição -> conferência -> aprovação  (aprovação SÓ admin, com comentário)
--     medição aprovada atualiza o % físico do item do orçamento (budget_items)
--
-- Regras da especificação (todas abaixo):
--  (1) Contrato: fornecedor, obra, itens do orçamento, valor (Σ itens, mantido
--      por trigger), prazo (data_inicio/data_fim), escopo, condições, retenção %
--      e alerta de vencimento (dias). Itens travam quando o contrato deixa de
--      ser 'rascunho'; mudança de valor = ADITIVO.
--  (2) Aditivos SOMAM ao valor do contrato (valor_delta, pode ser negativo =
--      estorno com motivo). Prazo pode ser estendido (novo_data_fim).
--  (3) Medição: contrato, período, por item quantidade contratada/executada e
--      preço; valor_bruto (Σ itens), descontos, retenções e valor_líquido
--      (bruto − desconto − retenção), mantidos por trigger.
--  (4) Fluxo medição -> conferência -> aprovação. Aprovar/recusar SÓ admin ou
--      diretor, com comentário (grava quem/quando). Conferência grava quem/quando.
--  (5) Medição APROVADA atualiza o % físico do item: % = Σ executado aprovado /
--      Σ quantidade contratada do item (limitado a 100).
--  (6) Comprometido = contratos ativos (valor + aditivos) + pedidos SEM contrato
--      vinculado; nunca soma contrato e pedido do mesmo escopo (pedido com
--      contract_id entra pelo contrato, não de novo). View v_project_committed.
--  (7) v_budget_item_quant: "contratado" passa a vir dos contratos (não mais 0);
--      acrescenta "medido" (Σ executado aprovado). Colunas antigas preservadas.
--  (8) Nada é apagado: contrato cancela com motivo (imutável depois); aditivo e
--      medição corrigem por estorno com motivo. Medição APROVADA é imutável.
--
-- Aditivo em purchase_orders: nova coluna contract_id (opcional) para a regra do
-- comprometido (pedido vinculado a contrato não conta de novo).
-- Views com security_invoker = true: o RLS do usuário vale por obra.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Contrato — fornecedor x obra, com escopo e condições
-- ----------------------------------------------------------------------------
create table obras.contracts (
  id                    uuid primary key default gen_random_uuid(),
  project_id            uuid not null references obras.projects(id) on delete cascade,
  supplier_id           uuid not null references obras.suppliers(id) on delete restrict,
  numero                int  not null default 1,
  titulo                text not null,
  objeto                text,                                  -- serviço / descrição do que foi contratado
  escopo                text,                                  -- escopo detalhado
  status                text not null default 'rascunho'
                          check (status in ('rascunho','ativo','suspenso','encerrado','cancelado')),
  valor_original        numeric(18,2) not null default 0,      -- Σ contract_items.total (mantido por trigger)
  data_inicio           date,
  data_fim              date,                                  -- prazo (vencimento)
  condicoes_pagamento   text,
  retencao_percent      numeric(7,4) not null default 0
                          check (retencao_percent >= 0 and retencao_percent <= 100),
  alerta_vencimento_dias int not null default 30 check (alerta_vencimento_dias >= 0),
  motivo_cancelamento   text,                                  -- (8) obrigatório se cancelado
  observacoes           text,
  is_demo               boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (project_id, numero)
);
create index on obras.contracts (project_id);
create index on obras.contracts (supplier_id);

create table obras.contract_items (
  id             uuid primary key default gen_random_uuid(),
  contract_id    uuid not null references obras.contracts(id) on delete cascade,
  project_id     uuid not null references obras.projects(id) on delete cascade,
  -- item do orçamento obrigatório
  budget_item_id uuid not null references obras.budget_items(id) on delete restrict,
  descricao      text not null,
  unidade        text,
  quantidade     numeric(16,4) not null default 0 check (quantidade >= 0),
  preco_unitario numeric(16,4) not null default 0 check (preco_unitario >= 0),
  total          numeric(18,2) generated always as
                   (round(coalesce(quantidade,0) * coalesce(preco_unitario,0), 2)) stored,
  created_at     timestamptz not null default now()
);
create index on obras.contract_items (contract_id);
create index on obras.contract_items (project_id);
create index on obras.contract_items (budget_item_id);

-- ----------------------------------------------------------------------------
-- 2. Aditivo — soma ao valor do contrato (valor_delta); pode estender o prazo
--    Sem DELETE: correção = aditivo de estorno (valor_delta negativo) com motivo.
-- ----------------------------------------------------------------------------
create table obras.contract_amendments (
  id            uuid primary key default gen_random_uuid(),
  contract_id   uuid not null references obras.contracts(id) on delete cascade,
  project_id    uuid not null references obras.projects(id) on delete cascade,
  numero        int  not null default 1,
  descricao     text not null,
  valor_delta   numeric(18,2) not null default 0,              -- soma ao valor; negativo = estorno
  novo_data_fim date,                                          -- novo prazo (opcional)
  motivo        text,                                          -- obrigatório quando valor_delta < 0
  criado_por    uuid references auth.users(id) on delete set null,
  is_demo       boolean not null default false,
  created_at    timestamptz not null default now(),
  unique (contract_id, numero)
);
create index on obras.contract_amendments (contract_id);
create index on obras.contract_amendments (project_id);

-- ----------------------------------------------------------------------------
-- 3. Medição — período medido de um contrato
--    valor_bruto (Σ itens) e valor_liquido (bruto − desconto − retenção)
--    mantidos por trigger. Fluxo: rascunho -> conferida -> aprovada/recusada.
-- ----------------------------------------------------------------------------
create table obras.measurements (
  id                    uuid primary key default gen_random_uuid(),
  project_id            uuid not null references obras.projects(id) on delete cascade,
  contract_id           uuid not null references obras.contracts(id) on delete restrict,
  numero                int  not null default 1,
  periodo_inicio        date,
  periodo_fim           date,
  status                text not null default 'rascunho'
                          check (status in ('rascunho','conferida','aprovada','recusada')),
  valor_bruto           numeric(18,2) not null default 0,      -- Σ measurement_items.total (trigger)
  desconto              numeric(18,2) not null default 0 check (desconto >= 0),
  retencao              numeric(18,2) not null default 0 check (retencao >= 0),
  valor_liquido         numeric(18,2) not null default 0,      -- bruto − desconto − retenção (trigger)
  conferencia_comentario text,
  conferido_por         uuid references auth.users(id) on delete set null,
  conferido_em          timestamptz,
  decisao_comentario    text,                                  -- (4) comentário da aprovação/recusa
  aprovado_por          uuid references auth.users(id) on delete set null,
  aprovado_em           timestamptz,
  observacoes           text,
  is_demo               boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (contract_id, numero)
);
create index on obras.measurements (project_id);
create index on obras.measurements (contract_id);

create table obras.measurement_items (
  id                   uuid primary key default gen_random_uuid(),
  measurement_id       uuid not null references obras.measurements(id) on delete cascade,
  contract_item_id     uuid not null references obras.contract_items(id) on delete restrict,
  project_id           uuid not null references obras.projects(id) on delete cascade,
  -- item do orçamento obrigatório (para o % físico e a view de quantitativos)
  budget_item_id       uuid not null references obras.budget_items(id) on delete restrict,
  descricao            text not null,
  unidade              text,
  quantidade_contratada numeric(16,4) not null default 0,      -- foto do contratado no item
  quantidade_executada  numeric(16,4) not null default 0,      -- medido no período (negativo = estorno)
  preco_unitario        numeric(16,4) not null default 0 check (preco_unitario >= 0),
  total                 numeric(18,2) generated always as
                          (round(coalesce(quantidade_executada,0) * coalesce(preco_unitario,0), 2)) stored,
  created_at            timestamptz not null default now()
);
create index on obras.measurement_items (measurement_id);
create index on obras.measurement_items (contract_item_id);
create index on obras.measurement_items (project_id);
create index on obras.measurement_items (budget_item_id);

-- ----------------------------------------------------------------------------
-- 4. Pedido vinculado a contrato (aditivo em purchase_orders da Etapa 3)
--    (6) pedido COM contract_id já está dentro do contrato: não conta de novo
--        no comprometido. Pedido SEM contract_id conta.
-- ----------------------------------------------------------------------------
alter table obras.purchase_orders
  add column contract_id uuid references obras.contracts(id) on delete set null;
create index on obras.purchase_orders (contract_id);

-- ----------------------------------------------------------------------------
-- 5. GUARDAS (regras no banco) — triggers
-- ----------------------------------------------------------------------------

-- 5.1 Valor do contrato = Σ itens (mantido por trigger).
create or replace function obras.fn_contract_recalc() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
declare v_cid uuid := coalesce(new.contract_id, old.contract_id); v_soma numeric;
begin
  select coalesce(sum(total),0) into v_soma from obras.contract_items where contract_id = v_cid;
  update obras.contracts set valor_original = v_soma, updated_at = now() where id = v_cid;
  return null;
end $$;

-- 5.2 Contrato: não se apaga; cancelar exige motivo; cancelado é imutável;
--     para ativar, exige ao menos um item.
create or replace function obras.fn_guard_contract() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Contrato não pode ser apagado. Correção = cancelar com motivo.';
  end if;
  if tg_op = 'UPDATE' and old.status = 'cancelado' then
    raise exception 'Contrato cancelado é imutável.';
  end if;
  if new.status = 'cancelado' and coalesce(btrim(new.motivo_cancelamento), '') = '' then
    raise exception 'Cancelar o contrato exige motivo.';
  end if;
  if tg_op = 'UPDATE' and new.status = 'ativo' and old.status <> 'ativo' then
    if (select count(*) from obras.contract_items where contract_id = new.id) = 0 then
      raise exception 'Para ativar o contrato, cadastre ao menos um item.';
    end if;
  end if;
  return new;
end $$;

-- 5.3 Itens do contrato: livres só enquanto 'rascunho'; depois, mudança = aditivo.
create or replace function obras.fn_guard_contract_items() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
declare v_status text;
begin
  select status into v_status from obras.contracts where id = coalesce(new.contract_id, old.contract_id);
  if v_status is distinct from 'rascunho' then
    raise exception 'Contrato já não é rascunho: itens não mudam. Ajuste por aditivo.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- 5.4 Aditivo: só em contrato ativo/suspenso; redução exige motivo; não se apaga.
create or replace function obras.fn_guard_amendment() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
declare v_cs text;
begin
  if tg_op = 'DELETE' then
    raise exception 'Aditivo não pode ser apagado. Correção = aditivo de estorno (valor negativo) com motivo.';
  end if;
  select status into v_cs from obras.contracts where id = new.contract_id;
  if v_cs not in ('ativo','suspenso') then
    raise exception 'Aditivo só em contrato ativo ou suspenso (este está %).', v_cs;
  end if;
  if new.valor_delta < 0 and coalesce(btrim(new.motivo), '') = '' then
    raise exception 'Aditivo de redução (estorno) exige motivo.';
  end if;
  new.criado_por := coalesce(new.criado_por, auth.uid());
  return new;
end $$;

-- 5.5 Medição: fluxo rascunho -> conferida -> aprovada/recusada; aprovar/recusar
--     só admin, com comentário; aprovada é imutável; não se apaga; mantém líquido.
create or replace function obras.fn_guard_measurement() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Medição não pode ser apagada. Correção = nova medição de estorno (quantidades negativas) com motivo.';
  end if;

  -- líquido sempre coerente (bruto é mantido por fn_measurement_recalc)
  new.valor_liquido := coalesce(new.valor_bruto,0) - coalesce(new.desconto,0) - coalesce(new.retencao,0);

  if tg_op = 'INSERT' then
    if new.status is distinct from 'rascunho' then
      raise exception 'A medição nasce como rascunho.';
    end if;
    return new;
  end if;

  -- UPDATE
  if old.status = 'aprovada' then
    raise exception 'Medição aprovada é imutável.';
  end if;

  if new.status is distinct from old.status then
    if old.status = 'rascunho' and new.status not in ('rascunho','conferida') then
      raise exception 'Do rascunho a medição só vai para conferida.';
    end if;
    if old.status = 'conferida' and new.status not in ('rascunho','conferida','aprovada','recusada') then
      raise exception 'Da conferência a medição é aprovada, recusada ou volta para rascunho.';
    end if;
    if old.status = 'recusada' and new.status not in ('rascunho','recusada') then
      raise exception 'Medição recusada só volta para rascunho.';
    end if;

    if new.status = 'conferida' then
      new.conferido_por := coalesce(new.conferido_por, auth.uid());
      new.conferido_em  := coalesce(new.conferido_em, now());
    end if;

    if new.status in ('aprovada','recusada') then
      if auth.uid() is not null and not obras.is_admin() then
        raise exception 'Só administrador ou diretor aprova ou recusa a medição.';
      end if;
      if coalesce(btrim(new.decisao_comentario), '') = '' then
        raise exception 'A decisão da medição exige um comentário.';
      end if;
      new.aprovado_por := coalesce(new.aprovado_por, auth.uid());
      new.aprovado_em  := coalesce(new.aprovado_em, now());
    end if;
  end if;

  return new;
end $$;

-- 5.6 Itens da medição: recalcula bruto/líquido da medição-pai.
create or replace function obras.fn_measurement_recalc() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
declare v_mid uuid := coalesce(new.measurement_id, old.measurement_id); v_soma numeric;
begin
  select coalesce(sum(total),0) into v_soma from obras.measurement_items where measurement_id = v_mid;
  update obras.measurements m
     set valor_bruto   = v_soma,
         valor_liquido = v_soma - coalesce(m.desconto,0) - coalesce(m.retencao,0),
         updated_at    = now()
   where m.id = v_mid;
  return null;
end $$;

-- 5.7 Itens da medição: livres só enquanto a medição é 'rascunho'.
create or replace function obras.fn_guard_measurement_items() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
declare v_status text;
begin
  select status into v_status from obras.measurements where id = coalesce(new.measurement_id, old.measurement_id);
  if v_status is distinct from 'rascunho' then
    raise exception 'Medição já conferida/decidida: itens não mudam. Correção = nova medição de estorno.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- 5.8 (5) Medição APROVADA atualiza o % físico dos itens do orçamento tocados.
--     % = Σ executado (medições aprovadas) / Σ quantidade contratada (contratos
--     ativos/suspensos/encerrados), limitado a 100.
create or replace function obras.fn_measurement_apply_fisico() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
begin
  if new.status = 'aprovada' and old.status is distinct from 'aprovada' then
    update obras.budget_items bi
       set percent_fisico = sub.pct, updated_at = now()
      from (
        select d.budget_item_id,
               case when c.qtd > 0
                    then least(100, round(e.exec / c.qtd * 100, 2))
                    else 0 end as pct
        from (select distinct budget_item_id from obras.measurement_items where measurement_id = new.id) d
        left join lateral (
          select coalesce(sum(m2i.quantidade_executada),0) as exec
          from obras.measurement_items m2i
          join obras.measurements m2 on m2.id = m2i.measurement_id
          where m2i.budget_item_id = d.budget_item_id and m2.status = 'aprovada'
        ) e on true
        left join lateral (
          select coalesce(sum(ci.quantidade),0) as qtd
          from obras.contract_items ci
          join obras.contracts ct on ct.id = ci.contract_id
          where ci.budget_item_id = d.budget_item_id
            and ct.status in ('ativo','suspenso','encerrado')
        ) c on true
      ) sub
     where bi.id = sub.budget_item_id;
  end if;
  return new;
end $$;

-- 5.9 Pedido vinculado a contrato: mesma obra, mesmo fornecedor, não cancelado.
create or replace function obras.fn_guard_order_contract() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
declare v_proj uuid; v_sup uuid; v_cs text;
begin
  if new.contract_id is not null then
    select project_id, supplier_id, status into v_proj, v_sup, v_cs
      from obras.contracts where id = new.contract_id;
    if v_proj is distinct from new.project_id then
      raise exception 'O contrato do pedido pertence a outra obra.';
    end if;
    if v_cs = 'cancelado' then
      raise exception 'Pedido não pode ser vinculado a contrato cancelado.';
    end if;
    if new.supplier_id is distinct from v_sup then
      raise exception 'O fornecedor do pedido deve ser o mesmo do contrato vinculado.';
    end if;
  end if;
  return new;
end $$;

create trigger trg_contract_recalc        after  insert or update or delete on obras.contract_items      for each row execute function obras.fn_contract_recalc();
create trigger trg_guard_contract         before insert or update or delete on obras.contracts           for each row execute function obras.fn_guard_contract();
create trigger trg_guard_contract_items   before insert or update or delete on obras.contract_items      for each row execute function obras.fn_guard_contract_items();
create trigger trg_guard_amendment        before insert or update or delete on obras.contract_amendments for each row execute function obras.fn_guard_amendment();
create trigger trg_guard_measurement      before insert or update or delete on obras.measurements        for each row execute function obras.fn_guard_measurement();
create trigger trg_measurement_apply_fisico after update                    on obras.measurements        for each row execute function obras.fn_measurement_apply_fisico();
create trigger trg_measurement_recalc     after  insert or update or delete on obras.measurement_items   for each row execute function obras.fn_measurement_recalc();
create trigger trg_guard_measurement_items before insert or update or delete on obras.measurement_items  for each row execute function obras.fn_guard_measurement_items();
create trigger trg_guard_order_contract   before insert or update            on obras.purchase_orders     for each row execute function obras.fn_guard_order_contract();

-- ----------------------------------------------------------------------------
-- 6. Auditoria (reutiliza obras.fn_audit da Etapa 1)
-- ----------------------------------------------------------------------------
create trigger trg_audit_contracts           after insert or update or delete on obras.contracts           for each row execute function obras.fn_audit();
create trigger trg_audit_contract_items      after insert or update or delete on obras.contract_items      for each row execute function obras.fn_audit();
create trigger trg_audit_contract_amendments after insert or update or delete on obras.contract_amendments for each row execute function obras.fn_audit();
create trigger trg_audit_measurements        after insert or update or delete on obras.measurements        for each row execute function obras.fn_audit();
create trigger trg_audit_measurement_items   after insert or update or delete on obras.measurement_items   for each row execute function obras.fn_audit();

-- ----------------------------------------------------------------------------
-- 7. Quantitativos por item — REESCREVE a view da Etapa 3.
--    (7) "contratado" agora vem dos contratos (ativo/suspenso/encerrado);
--        acrescenta "medido" (Σ executado em medições aprovadas).
--    Colunas antigas preservadas na mesma ordem (create or replace só acrescenta
--    coluna no fim). "contratado" muda de 0 para expressão real (mesmo nome/tipo).
-- ----------------------------------------------------------------------------
create or replace view obras.v_budget_item_quant
  with (security_invoker = true) as
with cotado as (
  select qi.budget_item_id, sum(qi.quantidade) as q
  from obras.quote_items qi
  join obras.quotes qt on qt.id = qi.quote_id
  where qt.status = 'escolhida'
  group by qi.budget_item_id
), contratado as (
  select ci.budget_item_id, sum(ci.quantidade) as q
  from obras.contract_items ci
  join obras.contracts c on c.id = ci.contract_id
  where c.status in ('ativo','suspenso','encerrado')
  group by ci.budget_item_id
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
), medido as (
  select mi.budget_item_id, sum(mi.quantidade_executada) as q
  from obras.measurement_items mi
  join obras.measurements m on m.id = mi.measurement_id
  where m.status = 'aprovada'
  group by mi.budget_item_id
)
select
  bi.id,
  bi.project_id,
  coalesce(bi.quantidade, 0) as previsto,
  coalesce((select q from cotado     where cotado.budget_item_id     = bi.id), 0) as cotado,
  coalesce((select q from contratado where contratado.budget_item_id = bi.id), 0) as contratado,
  coalesce((select q from comprado   where comprado.budget_item_id   = bi.id), 0) as comprado,
  coalesce((select q from recebido   where recebido.budget_item_id   = bi.id), 0) as recebido,
  coalesce((select q from utilizado  where utilizado.budget_item_id  = bi.id), 0) as utilizado,
  coalesce(bi.quantidade, 0)
    - coalesce((select q from utilizado where utilizado.budget_item_id = bi.id), 0) as restante,
  coalesce((select q from medido     where medido.budget_item_id     = bi.id), 0) as medido
from obras.budget_items bi;

-- ----------------------------------------------------------------------------
-- 8. Totais por contrato — valor atual (original + aditivos), medido e saldo.
-- ----------------------------------------------------------------------------
create or replace view obras.v_contract_totals
  with (security_invoker = true) as
select
  c.id          as contract_id,
  c.project_id,
  coalesce(c.valor_original, 0) as valor_original,
  coalesce((select sum(a.valor_delta) from obras.contract_amendments a where a.contract_id = c.id), 0) as aditivos,
  coalesce(c.valor_original, 0)
    + coalesce((select sum(a.valor_delta) from obras.contract_amendments a where a.contract_id = c.id), 0) as valor_atual,
  coalesce((select sum(m.valor_liquido) from obras.measurements m
              where m.contract_id = c.id and m.status = 'aprovada'), 0) as medido_aprovado,
  (coalesce(c.valor_original, 0)
     + coalesce((select sum(a.valor_delta) from obras.contract_amendments a where a.contract_id = c.id), 0))
   - coalesce((select sum(m.valor_liquido) from obras.measurements m
                 where m.contract_id = c.id and m.status = 'aprovada'), 0) as saldo
from obras.contracts c;

-- ----------------------------------------------------------------------------
-- 9. Comprometido por obra (6):
--    contratos ativos/suspensos (valor + aditivos) + pedidos SEM contrato
--    vinculado (emitidos). Pedido COM contract_id entra pelo contrato: não soma
--    de novo (nunca soma contrato e pedido do mesmo escopo).
-- ----------------------------------------------------------------------------
create or replace view obras.v_project_committed
  with (security_invoker = true) as
with contratos as (
  select vt.project_id, sum(vt.valor_atual) as v
  from obras.v_contract_totals vt
  join obras.contracts c on c.id = vt.contract_id
  where c.status in ('ativo','suspenso')
  group by vt.project_id
), pedidos_sem_contrato as (
  select po.project_id, sum(poi.total) as v
  from obras.purchase_order_items poi
  join obras.purchase_orders po on po.id = poi.order_id
  where po.contract_id is null
    and po.status in ('emitido','recebido_parcial','recebido')
  group by po.project_id
)
select
  p.id as project_id,
  coalesce((select v from contratos             where contratos.project_id             = p.id), 0) as comprometido_contratos,
  coalesce((select v from pedidos_sem_contrato  where pedidos_sem_contrato.project_id  = p.id), 0) as comprometido_pedidos,
  coalesce((select v from contratos             where contratos.project_id             = p.id), 0)
    + coalesce((select v from pedidos_sem_contrato where pedidos_sem_contrato.project_id = p.id), 0) as comprometido
from obras.projects p;

-- ----------------------------------------------------------------------------
-- 10. RLS
--     Leitura: usuário do módulo + membro da obra (obras.is_member).
--     Escrita: obras.pode_editar_orcamento (admin OU eng/arq da obra).
--     Regras finas (sem delete, imutabilidade, aprovação só-admin) nos guards.
-- ----------------------------------------------------------------------------
alter table obras.contracts           enable row level security;
alter table obras.contract_items      enable row level security;
alter table obras.contract_amendments enable row level security;
alter table obras.measurements        enable row level security;
alter table obras.measurement_items   enable row level security;

create policy c_read  on obras.contracts for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy c_write on obras.contracts for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy ci_read  on obras.contract_items for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy ci_write on obras.contract_items for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy ca_read  on obras.contract_amendments for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy ca_write on obras.contract_amendments for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy m_read  on obras.measurements for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy m_write on obras.measurements for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy mi_read  on obras.measurement_items for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy mi_write on obras.measurement_items for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

commit;

-- ============================================================================
-- NOTAS
-- - Valor do contrato = Σ contract_items.total (fn_contract_recalc); aditivos
--   somam em v_contract_totals.valor_atual; o app só lê.
-- - Medição: valor_bruto = Σ itens; valor_liquido = bruto − desconto − retenção
--   (fn_measurement_recalc + fn_guard_measurement). Retenção sugerida pelo app a
--   partir de contracts.retencao_percent; o banco guarda o valor efetivo.
-- - Fluxo medição: rascunho -> conferida -> aprovada/recusada. Aprovar/recusar
--   só admin/diretor, com comentário. Aprovada é imutável e dispara o % físico.
-- - % físico do item = Σ executado aprovado / Σ contratado (limitado a 100),
--   recalculado quando a medição é aprovada (fn_measurement_apply_fisico).
-- - "Nada é apagado": contrato cancela com motivo; aditivo e medição corrigem
--   por estorno (valor/quantidade negativa) com motivo.
-- - v_budget_item_quant: "contratado" agora vem dos contratos; "medido" novo.
-- - v_project_committed: comprometido = contratos ativos (valor+aditivos) +
--   pedidos sem contract_id; pedido vinculado a contrato não conta de novo.
-- ============================================================================
