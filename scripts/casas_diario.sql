-- ============================================================================
-- Módulo CASAS — Diário da obra, trabalhadores, fotos e avanço (% por etapa)
-- ============================================================================
-- ADITIVO sobre scripts/casas.sql (já aplicado). NÃO recria, NÃO apaga e NÃO
-- altera nada da FAZENDA nem o que já existe em CASAS além do que o pedido pede
-- explicitamente (coluna peso nas etapas, coluna percentual em casa_etapas e as
-- duas views de cálculo, que são reescritas para somar as diárias do diário).
--
-- Tudo no schema "obras" (já exposto na API). Fotos no bucket privado "casas"
-- (já criado em casas.sql, com políticas por módulo) — nada de Storage a mudar.
-- RLS: só quem tem o módulo 'casas' (public.has_modulo('casas')).
--
-- O QUE ESTE SCRIPT FAZ
--   1. obras.etapas       + coluna peso (peso de cada etapa no total da casa).
--   2. obras.casa_etapas  + coluna percentual (0..100, avanço da etapa na casa).
--   3. obras.trabalhadores            — cadastro (nome, função, diária, ativo).
--   4. obras.diario                   — um por casa por dia (responsável, obs).
--   5. obras.diario_fotos             — fotos do dia (etapa, legenda, bucket).
--   6. obras.diario_trabalhadores     — quem trabalhou (etapa, período, valor
--                                        gravado no dia = diária ou metade).
--   7. obras.casa_etapa_avancos       — histórico de quem mudou o % e quando.
--   8. Views reescritas:
--        v_casa_etapa_totais — mão de obra por etapa = lançamentos mão de obra
--                              + diárias do diário; + peso e percentual da etapa.
--        v_casa_totais       — custo_obra/mão de obra passam a incluir as
--                              diárias do diário; + percentual_obra.
--        v_casa_avanco       — % da obra = Σ(peso × % da etapa) ÷ 100.
--
-- DECISÕES (me avise se quiser trocar):
--   E1. Pesos iniciais (editáveis, somam 100): Terreno 0, Fundação 10,
--       Alvenaria/estrutura 25, Coberta 12, Instalações 12, Reboco/contrapiso 12,
--       Piso/revestimento 9, Portas/janelas 7, Pintura 6, Louças/metais/acab. 4,
--       Área externa 3.
--   E2. A diária é mão de obra: além de entrar no custo de mão de obra POR ETAPA
--       (pedido item 6), também entra no custo_obra e no % de mão de obra da casa
--       em v_casa_totais, para o total da casa continuar batendo com a soma das
--       etapas. Se preferir que a diária NÃO conte no custo total da casa, aviso.
--   E3. diario_trabalhadores.valor é gravado no dia (snapshot). Se a tela não
--       mandar o valor, um trigger calcula: diária × (meio_dia ⇒ 0,5; senão 1).
--       Mudar a diária do trabalhador depois NÃO altera os dias já lançados.
--   E4. diario_trabalhadores.etapa_numero é OBRIGATÓRIO (para atribuir o custo à
--       etapa). Em diario_fotos a etapa é opcional (foto geral do dia).
--
-- NÃO APLICAR AINDA. Commit primeiro; aplicar só após aviso.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Peso de cada etapa no total da casa (editável)
-- ----------------------------------------------------------------------------
alter table obras.etapas
  add column if not exists peso numeric(5,2) not null default 0;

update obras.etapas as e
set peso = v.peso
from (values
  (1,  0),   -- Terreno e documentação
  (2,  10),  -- Fundação
  (3,  25),  -- Alvenaria e estrutura
  (4,  12),  -- Coberta
  (5,  12),  -- Instalações elétrica e hidráulica
  (6,  12),  -- Reboco e contrapiso
  (7,  9),   -- Piso e revestimento
  (8,  7),   -- Portas e janelas
  (9,  6),   -- Pintura
  (10, 4),   -- Louças, metais e acabamento final
  (11, 3)    -- Área externa (muro, calçada)
) as v(numero, peso)
where e.numero = v.numero;

-- ----------------------------------------------------------------------------
-- 2. Percentual de avanço de cada etapa na casa (0..100)
-- ----------------------------------------------------------------------------
alter table obras.casa_etapas
  add column if not exists percentual numeric(5,2) not null default 0
    check (percentual >= 0 and percentual <= 100);

-- ----------------------------------------------------------------------------
-- 3. Trabalhadores (cadastro)
-- ----------------------------------------------------------------------------
create table if not exists obras.trabalhadores (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,
  funcao        text,                                   -- pedreiro, servente...
  valor_diaria  numeric(14,2) not null default 0,       -- R$/dia
  ativo         boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 4. Diário da obra — um por casa por dia
-- ----------------------------------------------------------------------------
create table if not exists obras.diario (
  id           uuid primary key default gen_random_uuid(),
  casa_id      uuid not null references obras.casas(id) on delete cascade,
  data         date not null default current_date,
  responsavel  text,
  observacao   text,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (casa_id, data)
);

create index if not exists idx_diario_casa_data on obras.diario (casa_id, data desc);

-- ----------------------------------------------------------------------------
-- 5. Fotos do dia (bucket privado "casas")
-- ----------------------------------------------------------------------------
create table if not exists obras.diario_fotos (
  id            uuid primary key default gen_random_uuid(),
  diario_id     uuid not null references obras.diario(id) on delete cascade,
  etapa_numero  int references obras.etapas(numero),     -- opcional (foto geral)
  foto_path     text not null,                           -- caminho no bucket "casas"
  legenda       text,
  created_at    timestamptz not null default now()
);

create index if not exists idx_diario_fotos_diario on obras.diario_fotos (diario_id);

-- ----------------------------------------------------------------------------
-- 6. Quem trabalhou no dia (período, etapa, valor gravado no dia)
-- ----------------------------------------------------------------------------
create table if not exists obras.diario_trabalhadores (
  id              uuid primary key default gen_random_uuid(),
  diario_id       uuid not null references obras.diario(id)         on delete cascade,
  trabalhador_id  uuid not null references obras.trabalhadores(id),
  etapa_numero    int  not null references obras.etapas(numero),
  periodo         text not null check (periodo in ('dia_inteiro','meio_dia')),
  valor           numeric(14,2) not null,                -- snapshot: diária ou metade
  created_at      timestamptz not null default now(),
  -- um trabalhador uma vez por diário/etapa
  unique (diario_id, trabalhador_id, etapa_numero)
);

create index if not exists idx_diario_trab_diario on obras.diario_trabalhadores (diario_id);
create index if not exists idx_diario_trab_trab   on obras.diario_trabalhadores (trabalhador_id);

-- ----------------------------------------------------------------------------
-- 7. Histórico de avanço (quem mudou o % de cada etapa e quando)
-- ----------------------------------------------------------------------------
create table if not exists obras.casa_etapa_avancos (
  id            uuid primary key default gen_random_uuid(),
  casa_id       uuid not null,
  etapa_numero  int  not null,
  percentual    numeric(5,2) not null check (percentual >= 0 and percentual <= 100),
  alterado_por  uuid,
  alterado_em   timestamptz not null default now(),
  foreign key (casa_id, etapa_numero)
    references obras.casa_etapas(casa_id, etapa_numero) on delete cascade
);

create index if not exists idx_avancos_casa_etapa
  on obras.casa_etapa_avancos (casa_id, etapa_numero, alterado_em desc);

-- ----------------------------------------------------------------------------
-- 8. Triggers
-- ----------------------------------------------------------------------------

-- 8.1 updated_at (obras.fn_touch já existe, criado em casas.sql)
drop trigger if exists trg_touch_trabalhadores on obras.trabalhadores;
create trigger trg_touch_trabalhadores before update on obras.trabalhadores
  for each row execute function obras.fn_touch();

drop trigger if exists trg_touch_diario on obras.diario;
create trigger trg_touch_diario before update on obras.diario
  for each row execute function obras.fn_touch();

-- 8.2 valor da diária gravado no dia (snapshot) quando a tela não manda o valor
create or replace function obras.fn_diario_trab_valor() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
declare v_diaria numeric(14,2);
begin
  if new.valor is null then
    select valor_diaria into v_diaria from obras.trabalhadores where id = new.trabalhador_id;
    new.valor := coalesce(v_diaria, 0) * (case when new.periodo = 'meio_dia' then 0.5 else 1 end);
  end if;
  return new;
end $$;

drop trigger if exists trg_diario_trab_valor on obras.diario_trabalhadores;
create trigger trg_diario_trab_valor before insert on obras.diario_trabalhadores
  for each row execute function obras.fn_diario_trab_valor();

-- 8.3 histórico de avanço: grava quando o percentual da etapa muda
create or replace function obras.fn_casa_etapa_avanco_hist() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
begin
  if new.percentual is distinct from old.percentual then
    insert into obras.casa_etapa_avancos (casa_id, etapa_numero, percentual, alterado_por)
    values (new.casa_id, new.etapa_numero, new.percentual, auth.uid());
  end if;
  return new;
end $$;

drop trigger if exists trg_casa_etapa_avanco_hist on obras.casa_etapas;
create trigger trg_casa_etapa_avanco_hist after update on obras.casa_etapas
  for each row execute function obras.fn_casa_etapa_avanco_hist();

-- ----------------------------------------------------------------------------
-- 9. Views reescritas (security_invoker => respeitam o RLS das tabelas-base)
--    Drop + create para poder mudar as colunas livremente. Nenhum objeto do
--    banco depende delas (as telas consultam por nome via PostgREST).
-- ----------------------------------------------------------------------------

drop view if exists obras.v_casa_etapa_totais;
drop view if exists obras.v_casa_totais;
drop view if exists obras.v_casa_avanco;

-- 9.1 Por casa e etapa: material, mão de obra (lançamentos + diárias do diário),
--     outros, total; + peso e percentual da etapa.
create view obras.v_casa_etapa_totais
  with (security_invoker = true) as
with diarias as (
  select d.casa_id, dt.etapa_numero, sum(dt.valor) as total
  from obras.diario_trabalhadores dt
  join obras.diario d on d.id = dt.diario_id
  group by d.casa_id, dt.etapa_numero
)
select
  c.id                                                            as casa_id,
  e.numero                                                        as etapa_numero,
  e.nome                                                          as etapa_nome,
  e.peso                                                          as etapa_peso,
  coalesce(ce.status, 'nao_iniciada')                             as status,
  coalesce(ce.percentual, 0)                                      as percentual,
  coalesce(sum(l.valor) filter (where l.tipo = 'material'), 0)    as total_material,
  coalesce(sum(l.valor) filter (where l.tipo = 'mao_obra'), 0)
    + coalesce(max(di.total), 0)                                  as total_mao_obra,
  coalesce(sum(l.valor) filter (where l.tipo = 'outros'), 0)      as total_outros,
  coalesce(sum(l.valor), 0) + coalesce(max(di.total), 0)          as total_etapa
from obras.casas c
cross join obras.etapas e
left join obras.casa_etapas ce on ce.casa_id = c.id and ce.etapa_numero = e.numero
left join obras.lancamentos l  on l.casa_id  = c.id and l.etapa_numero  = e.numero
left join diarias di           on di.casa_id = c.id and di.etapa_numero = e.numero
group by c.id, e.numero, e.nome, e.peso, ce.status, ce.percentual;

-- 9.2 % da obra = Σ(peso × % da etapa) ÷ 100  (0..100)
create view obras.v_casa_avanco
  with (security_invoker = true) as
select
  c.id                                                            as casa_id,
  coalesce(sum(e.peso * coalesce(ce.percentual, 0)) / 100.0, 0)   as percentual_obra
from obras.casas c
cross join obras.etapas e
left join obras.casa_etapas ce on ce.casa_id = c.id and ce.etapa_numero = e.numero
group by c.id;

-- 9.3 Por casa: custos (incl. diárias), custo/m², % mão de obra, preço mínimo,
--     retorno do aluguel e % da obra.
create view obras.v_casa_totais
  with (security_invoker = true) as
with ag as (
  select
    casa_id,
    coalesce(sum(valor), 0)                                   as custo_lanc,
    coalesce(sum(valor) filter (where tipo = 'mao_obra'), 0)  as mo_lanc
  from obras.lancamentos
  group by casa_id
),
diarias as (
  select d.casa_id, coalesce(sum(dt.valor), 0) as total
  from obras.diario_trabalhadores dt
  join obras.diario d on d.id = dt.diario_id
  group by d.casa_id
),
avanco as (
  select
    c.id as casa_id,
    coalesce(sum(e.peso * coalesce(ce.percentual, 0)) / 100.0, 0) as percentual_obra
  from obras.casas c
  cross join obras.etapas e
  left join obras.casa_etapas ce on ce.casa_id = c.id and ce.etapa_numero = e.numero
  group by c.id
)
select
  c.id,
  c.nome,
  c.situacao,
  c.area_construida,
  c.custo_terreno,
  c.aluguel_esperado,
  -- custo da obra = lançamentos + diárias do diário (E2)
  coalesce(ag.custo_lanc, 0) + coalesce(di.total, 0)              as custo_obra,
  coalesce(ag.custo_lanc, 0) + coalesce(di.total, 0) + c.custo_terreno
                                                                 as custo_total,
  -- D1: custo por m² = custo da obra ÷ área construída
  case when c.area_construida > 0
       then (coalesce(ag.custo_lanc, 0) + coalesce(di.total, 0)) / c.area_construida
  end                                                            as custo_por_m2,
  -- D2 + E2: % de mão de obra = (mão de obra lançada + diárias) ÷ custo da obra × 100
  case when (coalesce(ag.custo_lanc, 0) + coalesce(di.total, 0)) > 0
       then (coalesce(ag.mo_lanc, 0) + coalesce(di.total, 0))
            / (coalesce(ag.custo_lanc, 0) + coalesce(di.total, 0)) * 100
  end                                                            as perc_mao_obra,
  -- preço mínimo de venda = custo total × 1,30
  (coalesce(ag.custo_lanc, 0) + coalesce(di.total, 0) + c.custo_terreno) * 1.30
                                                                 as preco_minimo_venda,
  -- retorno do aluguel = aluguel ÷ custo total (% ao mês)
  case when (coalesce(ag.custo_lanc, 0) + coalesce(di.total, 0) + c.custo_terreno) > 0
       then c.aluguel_esperado
            / (coalesce(ag.custo_lanc, 0) + coalesce(di.total, 0) + c.custo_terreno) * 100
  end                                                            as retorno_aluguel_perc_mes,
  -- anos para o aluguel pagar a casa = custo total ÷ (aluguel × 12)
  case when c.aluguel_esperado > 0
       then (coalesce(ag.custo_lanc, 0) + coalesce(di.total, 0) + c.custo_terreno)
            / (c.aluguel_esperado * 12)
  end                                                            as anos_para_pagar,
  -- % da obra = Σ(peso × % da etapa) ÷ 100
  coalesce(av.percentual_obra, 0)                                as percentual_obra
from obras.casas c
left join ag      on ag.casa_id = c.id
left join diarias di on di.casa_id = c.id
left join avanco  av on av.casa_id = c.id;

-- ----------------------------------------------------------------------------
-- 10. RLS — só quem tem o módulo 'casas' (mesmo padrão de casas.sql)
-- ----------------------------------------------------------------------------
alter table obras.trabalhadores         enable row level security;
alter table obras.diario                enable row level security;
alter table obras.diario_fotos          enable row level security;
alter table obras.diario_trabalhadores  enable row level security;
alter table obras.casa_etapa_avancos    enable row level security;

drop policy if exists trabalhadores_all        on obras.trabalhadores;
drop policy if exists diario_all               on obras.diario;
drop policy if exists diario_fotos_all         on obras.diario_fotos;
drop policy if exists diario_trabalhadores_all on obras.diario_trabalhadores;
drop policy if exists casa_etapa_avancos_all   on obras.casa_etapa_avancos;

create policy trabalhadores_all on obras.trabalhadores for all to authenticated
  using (public.has_modulo('casas')) with check (public.has_modulo('casas'));

create policy diario_all on obras.diario for all to authenticated
  using (public.has_modulo('casas')) with check (public.has_modulo('casas'));

create policy diario_fotos_all on obras.diario_fotos for all to authenticated
  using (public.has_modulo('casas')) with check (public.has_modulo('casas'));

create policy diario_trabalhadores_all on obras.diario_trabalhadores for all to authenticated
  using (public.has_modulo('casas')) with check (public.has_modulo('casas'));

create policy casa_etapa_avancos_all on obras.casa_etapa_avancos for all to authenticated
  using (public.has_modulo('casas')) with check (public.has_modulo('casas'));

-- ----------------------------------------------------------------------------
-- 11. GRANTs (reforço nas tabelas novas; exposição do schema não muda)
-- ----------------------------------------------------------------------------
grant select, insert, update, delete
  on obras.trabalhadores, obras.diario, obras.diario_fotos,
     obras.diario_trabalhadores, obras.casa_etapa_avancos
  to authenticated;
grant all
  on obras.trabalhadores, obras.diario, obras.diario_fotos,
     obras.diario_trabalhadores, obras.casa_etapa_avancos
  to service_role;
grant execute on function obras.fn_diario_trab_valor()     to authenticated, service_role;
grant execute on function obras.fn_casa_etapa_avanco_hist() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 12. Trava: um trabalhador não pode passar de 1 dia na mesma data
--     (soma todas as etapas e casas; meio dia = 0,5). Aprovada e já aplicada
--     no banco; registrada aqui para o arquivo ficar igual ao banco.
-- ----------------------------------------------------------------------------
create or replace function obras.fn_diario_trab_max_um_dia() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
declare v_data date; v_ja numeric; v_nome text;
begin
  select data into v_data from obras.diario where id = new.diario_id;
  select coalesce(sum(case when dt.periodo = 'meio_dia' then 0.5 else 1 end), 0) into v_ja
  from obras.diario_trabalhadores dt join obras.diario d on d.id = dt.diario_id
  where dt.trabalhador_id = new.trabalhador_id and d.data = v_data and dt.id <> new.id;
  if v_ja + (case when new.periodo = 'meio_dia' then 0.5 else 1 end) > 1 then
    select nome into v_nome from obras.trabalhadores where id = new.trabalhador_id;
    raise exception '% já tem % dia lançado em %. Um trabalhador não pode passar de 1 dia na mesma data.',
      v_nome, v_ja, to_char(v_data, 'DD/MM/YYYY');
  end if;
  return new;
end $$;

drop trigger if exists trg_diario_trab_max_um_dia on obras.diario_trabalhadores;
create trigger trg_diario_trab_max_um_dia before insert or update on obras.diario_trabalhadores
  for each row execute function obras.fn_diario_trab_max_um_dia();

grant execute on function obras.fn_diario_trab_max_um_dia() to authenticated, service_role;

commit;
