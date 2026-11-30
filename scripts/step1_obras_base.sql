-- ============================================================================
-- Etapa 1 — Base do módulo OBRAS (schema "obras")
-- ============================================================================
-- Escopo (seção 10.1): auth/perfis, RLS, clientes, obras, membros,
--                      fornecedores, auditoria. Tudo no schema "obras".
-- NADA no schema public. NADA removido/alterado da fazenda.
--
-- Decisões:
--  - Exposição do schema na API: feita MANUALMENTE no painel (Settings > API >
--    Exposed schemas). Aqui só os GRANTs. NÃO mexer em pgrst.db_schemas.
--  - Escrita (INSERT/UPDATE/DELETE) na base: apenas perfil administrador/diretor.
--  - Leitura: RLS por obra (membro/admin) + cliente só vê a própria obra.
--    Cliente nunca vê fornecedores, outras obras, nem custo interno.
--
-- Funções SECURITY DEFINER (owner postgres) => bypassam RLS ao checar acesso.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 0. Schema
-- ----------------------------------------------------------------------------
create schema if not exists obras;

-- ----------------------------------------------------------------------------
-- 1. Catálogo de perfis (independente dos cargos da fazenda) — seção 7
-- ----------------------------------------------------------------------------
create table obras.roles (
  code               text primary key,
  nome               text not null,
  descricao          text,
  nivel              int  not null default 0,
  ver_custo_interno  boolean not null default true,
  created_at         timestamptz not null default now()
);

insert into obras.roles (code, nome, nivel, ver_custo_interno) values
  ('administrador', 'Administrador', 100, true),
  ('diretor',       'Diretor',        90, true),
  ('engenheiro',    'Engenheiro',     80, true),
  ('arquiteto',     'Arquiteto',      70, true),
  ('comprador',     'Comprador',      60, true),
  ('financeiro',    'Financeiro',     60, true),
  ('mestre_obra',   'Mestre de obra', 50, true),
  ('colaborador',   'Colaborador',    40, true),
  ('cliente',       'Cliente',        10, false);

-- ----------------------------------------------------------------------------
-- 2. Usuários do módulo Obras (link auth.users) — identidade própria de Obras
-- ----------------------------------------------------------------------------
create table obras.users (
  id         uuid primary key references auth.users(id) on delete cascade,
  nome       text not null,
  email      text,
  role_code  text not null references obras.roles(code),
  ativo      boolean not null default true,
  is_demo    boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 3. Clientes
-- ----------------------------------------------------------------------------
create table obras.clients (
  id             uuid primary key default gen_random_uuid(),
  razao_social   text not null,
  fantasia       text,
  cpf_cnpj       text,
  email          text,
  telefone       text,
  endereco       jsonb,
  portal_user_id uuid references auth.users(id) on delete set null, -- login do cliente no portal
  observacoes    text,
  is_demo        boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 4. Obras (projects) — inclui config da taxa de administração (seção 3)
-- ----------------------------------------------------------------------------
create table obras.projects (
  id                 uuid primary key default gen_random_uuid(),
  nome               text not null,
  client_id          uuid references obras.clients(id) on delete restrict,
  endereco           text,
  cidade             text,
  uf                 text,
  status             text not null default 'em_andamento'
                     check (status in ('planejamento','em_andamento','paralisada','concluida','cancelada')),
  data_inicio        date,
  data_fim_prevista  date,
  data_fim_real      date,
  -- Taxa de administração (seção 3)
  adm_tipo           text not null default 'perc_custo_pago'
                     check (adm_tipo in ('perc_custo_pago','perc_custo_realizado','valor_fixo_mensal')),
  adm_percentual     numeric(7,4),
  adm_valor_fixo     numeric(14,2),
  adm_periodicidade  text not null default 'mensal'
                     check (adm_periodicidade in ('mensal','quinzenal','por_medicao')),
  observacoes        text,
  is_demo            boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 5. Membros por obra (base do RLS por obra) — perfil por obra
-- ----------------------------------------------------------------------------
create table obras.project_members (
  id                uuid primary key default gen_random_uuid(),
  project_id        uuid not null references obras.projects(id) on delete cascade,
  user_id           uuid not null references auth.users(id) on delete cascade,
  role_code         text not null references obras.roles(code),
  ver_custo_interno boolean not null default true,
  is_demo           boolean not null default false,
  created_at        timestamptz not null default now(),
  unique (project_id, user_id)
);

-- ----------------------------------------------------------------------------
-- 6. Fornecedores
-- ----------------------------------------------------------------------------
create table obras.suppliers (
  id                   uuid primary key default gen_random_uuid(),
  razao_social         text not null,
  fantasia             text,
  cnpj                 text,
  email                text,
  telefone             text,
  endereco             jsonb,
  categoria            text,
  condicoes_pagamento  text,
  avaliacao            numeric(3,1),
  observacoes          text,
  is_demo              boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 7. Auditoria
-- ----------------------------------------------------------------------------
create table obras.audit_logs (
  id          bigint generated always as identity primary key,
  schema_name text not null,
  table_name  text not null,
  record_id   text,
  action      text not null check (action in ('INSERT','UPDATE','DELETE')),
  actor       uuid default auth.uid(),
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 8. Funções de acesso (SECURITY DEFINER — bypassam RLS)
-- ----------------------------------------------------------------------------
create or replace function obras.has_obras() returns boolean
  language sql stable security definer set search_path = public as $$
  select public.has_modulo('obras');
$$;

create or replace function obras.is_admin() returns boolean
  language sql stable security definer set search_path = obras, public as $$
  select exists (
    select 1 from obras.users
    where id = auth.uid() and ativo and role_code in ('administrador','diretor')
  );
$$;

create or replace function obras.is_member(p_project uuid) returns boolean
  language sql stable security definer set search_path = obras, public as $$
  select obras.is_admin() or exists (
    select 1 from obras.project_members
    where project_id = p_project and user_id = auth.uid()
  );
$$;

-- É equipe interna (vê fornecedores etc.): admin/diretor ou membro de alguma obra
create or replace function obras.is_staff() returns boolean
  language sql stable security definer set search_path = obras, public as $$
  select obras.is_admin() or exists (
    select 1 from obras.project_members where user_id = auth.uid()
  );
$$;

-- É o cliente dono da obra (portal)
create or replace function obras.is_client_of(p_project uuid) returns boolean
  language sql stable security definer set search_path = obras, public as $$
  select exists (
    select 1 from obras.projects pr
    join obras.clients c on c.id = pr.client_id
    where pr.id = p_project and c.portal_user_id = auth.uid()
  );
$$;

-- ----------------------------------------------------------------------------
-- 9. Trigger de auditoria
-- ----------------------------------------------------------------------------
create or replace function obras.fn_audit() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
begin
  insert into obras.audit_logs (schema_name, table_name, record_id, action, actor, old_data, new_data)
  values (
    tg_table_schema, tg_table_name,
    (case when tg_op = 'DELETE' then old.id else new.id end)::text,
    tg_op, auth.uid(),
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end
  );
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger trg_audit_users            after insert or update or delete on obras.users            for each row execute function obras.fn_audit();
create trigger trg_audit_clients          after insert or update or delete on obras.clients          for each row execute function obras.fn_audit();
create trigger trg_audit_projects         after insert or update or delete on obras.projects         for each row execute function obras.fn_audit();
create trigger trg_audit_project_members  after insert or update or delete on obras.project_members  for each row execute function obras.fn_audit();
create trigger trg_audit_suppliers        after insert or update or delete on obras.suppliers        for each row execute function obras.fn_audit();

-- ----------------------------------------------------------------------------
-- 10. RLS — habilita e cria políticas
--     Padrão por tabela: <t>_read (SELECT, escopo de leitura)
--                        <t>_write (ALL, só admin/diretor)
-- ----------------------------------------------------------------------------
alter table obras.roles            enable row level security;
alter table obras.users            enable row level security;
alter table obras.clients          enable row level security;
alter table obras.projects         enable row level security;
alter table obras.project_members  enable row level security;
alter table obras.suppliers        enable row level security;
alter table obras.audit_logs       enable row level security;

-- roles: todo mundo do módulo lê o catálogo; só admin escreve
create policy roles_read  on obras.roles for select to authenticated using (obras.has_obras());
create policy roles_write on obras.roles for all    to authenticated using (obras.is_admin()) with check (obras.is_admin());

-- users: admin vê todos; cada um vê o próprio registro
create policy users_read  on obras.users for select to authenticated
  using (obras.has_obras() and (obras.is_admin() or id = auth.uid()));
create policy users_write on obras.users for all to authenticated
  using (obras.is_admin()) with check (obras.is_admin());

-- clients: admin; equipe de alguma obra do cliente; o próprio cliente (portal)
create policy clients_read on obras.clients for select to authenticated
  using (
    obras.has_obras() and (
      obras.is_admin()
      or portal_user_id = auth.uid()
      or exists (
        select 1 from obras.projects pr
        join obras.project_members pm on pm.project_id = pr.id
        where pr.client_id = clients.id and pm.user_id = auth.uid()
      )
    )
  );
create policy clients_write on obras.clients for all to authenticated
  using (obras.is_admin()) with check (obras.is_admin());

-- projects: membros/admin; ou o cliente dono (portal)
create policy projects_read on obras.projects for select to authenticated
  using (obras.has_obras() and (obras.is_member(id) or obras.is_client_of(id)));
create policy projects_write on obras.projects for all to authenticated
  using (obras.is_admin()) with check (obras.is_admin());

-- project_members: membros/admin da obra veem a composição; só admin altera
create policy members_read on obras.project_members for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy members_write on obras.project_members for all to authenticated
  using (obras.is_admin()) with check (obras.is_admin());

-- suppliers: só equipe interna (cliente NUNCA vê fornecedores); só admin escreve
create policy suppliers_read on obras.suppliers for select to authenticated
  using (obras.has_obras() and obras.is_staff());
create policy suppliers_write on obras.suppliers for all to authenticated
  using (obras.is_admin()) with check (obras.is_admin());

-- audit_logs: só admin lê. Inserção acontece pelo trigger (SECURITY DEFINER),
-- então não há política de escrita para os papéis comuns.
create policy audit_read on obras.audit_logs for select to authenticated
  using (obras.is_admin());

-- ----------------------------------------------------------------------------
-- 11. GRANTs (exposição do schema na API é MANUAL no painel)
-- ----------------------------------------------------------------------------
grant usage on schema obras to authenticated, service_role, anon;

grant select, insert, update, delete on all tables in schema obras to authenticated;
grant all on all tables in schema obras to service_role;
grant execute on all functions in schema obras to authenticated, service_role;

-- Futuras tabelas/funções do schema (etapas 2-10) herdam os grants
alter default privileges in schema obras grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema obras grant all on tables to service_role;
alter default privileges in schema obras grant execute on functions to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 12. Seed mínimo: Jonathan (quem tem o módulo 'obras') entra como administrador
-- ----------------------------------------------------------------------------
insert into obras.users (id, nome, email, role_code, is_demo)
select p.id, p.nome, u.email, 'administrador', false
from public.profiles p
join auth.users u on u.id = p.id
join public.usuario_modulos um on um.user_id = p.id and um.modulo = 'obras'
on conflict (id) do nothing;

commit;
