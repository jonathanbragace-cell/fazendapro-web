-- ============================================================================
-- Módulo CASAS — substitui o módulo OBRAS (regime de administração foi abandonado)
-- ============================================================================
-- O schema "obras" é MANTIDO (já está exposto na API). Este script:
--   1. Apaga TUDO que havia dentro do schema obras (tabelas, views, funções,
--      triggers) — o schema em si continua existindo.
--   2. Troca, em public.usuario_modulos, o módulo 'obras' por 'casas'
--      (atualiza linhas + CHECK). Nada da FAZENDA é tocado.
--   3. Cria as tabelas novas de Casas dentro do schema obras.
--   4. Cria as views de cálculo.
--   5. RLS: só quem tem o módulo 'casas' (public.has_modulo('casas')) vê e lança.
--   6. Cria o bucket "casas" no Storage (fotos de recibo) com acesso restrito
--      ao módulo.
--
-- public.has_modulo(text) já existe (STABLE SECURITY DEFINER, lê
-- public.usuario_modulos bypassando RLS) — o mesmo usado pela FAZENDA.
--
-- DECISÕES documentadas (me avise se quiser trocar):
--   D1. "custo por m²" = CUSTO DA OBRA ÷ área construída (custo de construção
--       por m², sem o terreno). O terreno entra só no "custo total".
--   D2. "% de mão de obra" = total de mão de obra ÷ CUSTO DA OBRA × 100
--       (quanto da obra foi mão de obra; não considera o terreno).
--   D3. Bucket "casas" PRIVADO — a tela abre o recibo por URL assinada.
--
-- NÃO APLICAR AINDA. Commit primeiro; aplicar só após aviso.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 0. Garante o schema (sem recriar — mantém exposição na API e grants de uso)
-- ----------------------------------------------------------------------------
create schema if not exists obras;

-- ----------------------------------------------------------------------------
-- 1. Limpa TUDO que existe dentro do schema obras (mantém o schema)
--    Ordem: matviews -> views -> tabelas -> funções. CASCADE resolve dependências
--    (triggers caem junto com as tabelas/funções).
-- ----------------------------------------------------------------------------
do $$
declare r record;
begin
  for r in select matviewname from pg_matviews where schemaname = 'obras' loop
    execute format('drop materialized view if exists obras.%I cascade', r.matviewname);
  end loop;

  for r in select table_name from information_schema.views where table_schema = 'obras' loop
    execute format('drop view if exists obras.%I cascade', r.table_name);
  end loop;

  for r in select tablename from pg_tables where schemaname = 'obras' loop
    execute format('drop table if exists obras.%I cascade', r.tablename);
  end loop;

  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'obras'
  loop
    execute format('drop function if exists %s cascade', r.sig);
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 2. public.usuario_modulos — troca 'obras' por 'casas'
-- ----------------------------------------------------------------------------
alter table public.usuario_modulos drop constraint if exists usuario_modulos_modulo_check;
update public.usuario_modulos set modulo = 'casas' where modulo = 'obras';
alter table public.usuario_modulos
  add constraint usuario_modulos_modulo_check
  check (modulo = any (array['fazenda'::text, 'casas'::text]));

-- ----------------------------------------------------------------------------
-- 3. Tabelas de Casas
-- ----------------------------------------------------------------------------

-- 3.1 Casas
create table obras.casas (
  id                uuid primary key default gen_random_uuid(),
  nome              text not null,
  endereco          text,
  area_construida   numeric(10,2),                        -- m²
  custo_terreno     numeric(14,2) not null default 0,     -- R$
  aluguel_esperado  numeric(14,2) not null default 0,     -- R$/mês
  situacao          text not null default 'em_obra'
                    check (situacao in ('em_obra','pronta','alugada','vendida')),
  observacoes       text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- 3.2 Etapas (catálogo fixo de 11)
create table obras.etapas (
  numero  int  primary key,
  nome    text not null
);

insert into obras.etapas (numero, nome) values
  (1,  'Terreno e documentação'),
  (2,  'Fundação'),
  (3,  'Alvenaria e estrutura'),
  (4,  'Coberta'),
  (5,  'Instalações elétrica e hidráulica'),
  (6,  'Reboco e contrapiso'),
  (7,  'Piso e revestimento'),
  (8,  'Portas e janelas'),
  (9,  'Pintura'),
  (10, 'Louças, metais e acabamento final'),
  (11, 'Área externa (muro, calçada)');

-- 3.3 Status da etapa por casa
create table obras.casa_etapas (
  casa_id       uuid not null references obras.casas(id)  on delete cascade,
  etapa_numero  int  not null references obras.etapas(numero),
  status        text not null default 'nao_iniciada'
                check (status in ('nao_iniciada','em_andamento','concluida')),
  updated_at    timestamptz not null default now(),
  primary key (casa_id, etapa_numero)
);

-- 3.4 Lançamentos (gastos)
create table obras.lancamentos (
  id                uuid primary key default gen_random_uuid(),
  data              date not null default current_date,
  casa_id           uuid not null references obras.casas(id)   on delete cascade,
  etapa_numero      int  not null references obras.etapas(numero),
  tipo              text not null check (tipo in ('material','mao_obra','outros')),
  descricao         text,
  valor             numeric(14,2) not null default 0,
  recibo_path       text,                                   -- caminho no bucket "casas"
  -- Mão de obra (preenchido só quando tipo = 'mao_obra')
  trabalhador_nome  text,                                   -- pedreiro/servente
  mao_obra_regime   text check (mao_obra_regime in ('diaria','empreitada')),
  dias              int,                                    -- nº de dias quando diária
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- Campos de mão de obra só fazem sentido quando tipo = 'mao_obra'
  constraint lancamentos_mao_obra_ck check (
    tipo = 'mao_obra'
    or (trabalhador_nome is null and mao_obra_regime is null and dias is null)
  ),
  -- Quando o regime é diária, o nº de dias é obrigatório
  constraint lancamentos_dias_ck check (
    mao_obra_regime is distinct from 'diaria' or dias is not null
  )
);

create index idx_lancamentos_casa       on obras.lancamentos (casa_id);
create index idx_lancamentos_casa_etapa on obras.lancamentos (casa_id, etapa_numero);

-- ----------------------------------------------------------------------------
-- 4. Triggers auxiliares
-- ----------------------------------------------------------------------------

-- 4.1 updated_at automático
create or replace function obras.fn_touch() returns trigger
  language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger trg_touch_casas        before update on obras.casas        for each row execute function obras.fn_touch();
create trigger trg_touch_casa_etapas  before update on obras.casa_etapas  for each row execute function obras.fn_touch();
create trigger trg_touch_lancamentos  before update on obras.lancamentos  for each row execute function obras.fn_touch();

-- 4.2 Ao criar uma casa, já cria as 11 linhas de status (não iniciada)
create or replace function obras.fn_casa_seed_etapas() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
begin
  insert into obras.casa_etapas (casa_id, etapa_numero, status)
  select new.id, e.numero, 'nao_iniciada' from obras.etapas e
  on conflict (casa_id, etapa_numero) do nothing;
  return new;
end $$;

create trigger trg_casa_seed_etapas after insert on obras.casas
  for each row execute function obras.fn_casa_seed_etapas();

-- ----------------------------------------------------------------------------
-- 5. Views de cálculo (security_invoker => respeitam o RLS das tabelas-base)
-- ----------------------------------------------------------------------------

-- 5.1 Por casa e etapa: material, mão de obra, outros e total da etapa.
--     Cross join com etapas => sempre as 11 etapas, mesmo sem lançamento.
create view obras.v_casa_etapa_totais
  with (security_invoker = true) as
select
  c.id                                                                as casa_id,
  e.numero                                                            as etapa_numero,
  e.nome                                                              as etapa_nome,
  coalesce(ce.status, 'nao_iniciada')                                 as status,
  coalesce(sum(l.valor) filter (where l.tipo = 'material'), 0)        as total_material,
  coalesce(sum(l.valor) filter (where l.tipo = 'mao_obra'), 0)        as total_mao_obra,
  coalesce(sum(l.valor) filter (where l.tipo = 'outros'), 0)          as total_outros,
  coalesce(sum(l.valor), 0)                                           as total_etapa
from obras.casas c
cross join obras.etapas e
left join obras.casa_etapas ce on ce.casa_id = c.id and ce.etapa_numero = e.numero
left join obras.lancamentos l  on l.casa_id  = c.id and l.etapa_numero  = e.numero
group by c.id, e.numero, e.nome, ce.status;

-- 5.2 Por casa: custos, custo/m², % mão de obra, preço mínimo e retorno do aluguel.
create view obras.v_casa_totais
  with (security_invoker = true) as
with ag as (
  select
    casa_id,
    coalesce(sum(valor), 0)                                      as custo_obra,
    coalesce(sum(valor) filter (where tipo = 'mao_obra'), 0)     as total_mao_obra
  from obras.lancamentos
  group by casa_id
)
select
  c.id,
  c.nome,
  c.situacao,
  c.area_construida,
  c.custo_terreno,
  c.aluguel_esperado,
  coalesce(ag.custo_obra, 0)                                     as custo_obra,
  coalesce(ag.custo_obra, 0) + c.custo_terreno                   as custo_total,
  -- D1: custo por m² = custo da obra ÷ área construída
  case when c.area_construida > 0
       then coalesce(ag.custo_obra, 0) / c.area_construida end   as custo_por_m2,
  -- D2: % de mão de obra = mão de obra ÷ custo da obra × 100
  case when coalesce(ag.custo_obra, 0) > 0
       then coalesce(ag.total_mao_obra, 0) / ag.custo_obra * 100 end as perc_mao_obra,
  -- preço mínimo de venda = custo total × 1,30
  (coalesce(ag.custo_obra, 0) + c.custo_terreno) * 1.30          as preco_minimo_venda,
  -- retorno do aluguel = aluguel ÷ custo total (% ao mês)
  case when (coalesce(ag.custo_obra, 0) + c.custo_terreno) > 0
       then c.aluguel_esperado / (coalesce(ag.custo_obra, 0) + c.custo_terreno) * 100 end
                                                                 as retorno_aluguel_perc_mes,
  -- em quantos anos o aluguel paga a casa = custo total ÷ (aluguel × 12)
  case when c.aluguel_esperado > 0
       then (coalesce(ag.custo_obra, 0) + c.custo_terreno) / (c.aluguel_esperado * 12) end
                                                                 as anos_para_pagar
from obras.casas c
left join ag on ag.casa_id = c.id;

-- ----------------------------------------------------------------------------
-- 6. RLS — só quem tem o módulo 'casas' vê e lança
-- ----------------------------------------------------------------------------
alter table obras.casas        enable row level security;
alter table obras.etapas       enable row level security;
alter table obras.casa_etapas  enable row level security;
alter table obras.lancamentos  enable row level security;

create policy casas_all on obras.casas for all to authenticated
  using (public.has_modulo('casas')) with check (public.has_modulo('casas'));

create policy etapas_read on obras.etapas for select to authenticated
  using (public.has_modulo('casas'));

create policy casa_etapas_all on obras.casa_etapas for all to authenticated
  using (public.has_modulo('casas')) with check (public.has_modulo('casas'));

create policy lancamentos_all on obras.lancamentos for all to authenticated
  using (public.has_modulo('casas')) with check (public.has_modulo('casas'));

-- ----------------------------------------------------------------------------
-- 7. GRANTs (exposição do schema na API continua a mesma)
-- ----------------------------------------------------------------------------
grant usage on schema obras to authenticated, service_role, anon;

grant select, insert, update, delete on all tables in schema obras to authenticated;
grant all on all tables in schema obras to service_role;
grant execute on all functions in schema obras to authenticated, service_role;

alter default privileges in schema obras grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema obras grant all on tables to service_role;
alter default privileges in schema obras grant execute on functions to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 8. Storage — bucket "casas" (recibos). Privado; acesso só com o módulo.
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('casas', 'casas', false)
on conflict (id) do nothing;

drop policy if exists casas_storage_read   on storage.objects;
drop policy if exists casas_storage_insert on storage.objects;
drop policy if exists casas_storage_update on storage.objects;
drop policy if exists casas_storage_delete on storage.objects;

create policy casas_storage_read on storage.objects for select to authenticated
  using (bucket_id = 'casas' and public.has_modulo('casas'));
create policy casas_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'casas' and public.has_modulo('casas'));
create policy casas_storage_update on storage.objects for update to authenticated
  using (bucket_id = 'casas' and public.has_modulo('casas'))
  with check (bucket_id = 'casas' and public.has_modulo('casas'));
create policy casas_storage_delete on storage.objects for delete to authenticated
  using (bucket_id = 'casas' and public.has_modulo('casas'));

commit;
