-- ============================================================================
-- Etapa 2 — Orçamento analítico (schema "obras")
-- ============================================================================
-- Este arquivo reflete o estado REALMENTE APLICADO no banco (produção, projeto
-- "fazenda pro"), aplicado por fora em transação única, com 3 correções e 1
-- decisão sobre a primeira versão:
--   (1) budget_changes: coluna aprovado_por + constraint bc_aprovado_exige_cliente
--       (status 'aprovado' exige aprovado_por_cliente = true).
--   (2) contingency_movements: constraints cm_justificativa_obrigatoria,
--       cm_valor_nao_zero, cm_aprovado_exige_item.
--   (3) v_budget_leaf: orçado atualizado = total + alterações/extras aprovados
--       + contingência aprovada para o item (DECISÃO: uso de contingência é
--       transferência para o item — opção A).
--   + Guardas por trigger (fn_guard_budget_versions, fn_guard_budget_items,
--     fn_guard_decisao) e políticas de escrita sem DELETE em alteração/extra e
--     contingência (bc_insert/bc_update, cm_insert/cm_update).
--
-- Tudo no schema "obras". Nada no public. Aditivo — não altera fazenda nem Etapa 1.
-- Views com security_invoker = true: o RLS do usuário vale (não vaza entre obras).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Ambientes (catálogo global, editável) — seção 4, item 3
-- ----------------------------------------------------------------------------
create table obras.environments (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null,
  ordem      int  not null default 0,
  is_default boolean not null default true,
  is_demo    boolean not null default false,
  created_at timestamptz not null default now()
);

insert into obras.environments (nome, ordem) values
  ('Sala',1),('Cozinha',2),('Suíte master',3),('Suítes',4),('Banheiros',5),
  ('Lavabo',6),('Home',7),('Escritório',8),('Área gourmet',9),('Varanda',10),
  ('Piscina',11),('Jardim',12),('Garagem',13),('Área externa',14),('Outros',15);

-- ----------------------------------------------------------------------------
-- 2. Centros de custo POR OBRA — seção 4, item 4
-- ----------------------------------------------------------------------------
create table obras.cost_centers (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references obras.projects(id) on delete cascade,
  codigo     text,
  nome       text not null,
  is_demo    boolean not null default false,
  created_at timestamptz not null default now()
);
create index on obras.cost_centers (project_id);

-- ----------------------------------------------------------------------------
-- 3. Estrutura inicial editável (WBS padrão: 21 etapas + subetapas) — seção 4,
--    item 10. Catálogo global; modelo para instanciar o orçamento de uma obra.
-- ----------------------------------------------------------------------------
create table obras.wbs_templates (
  id        uuid primary key default gen_random_uuid(),
  parent_id uuid references obras.wbs_templates(id) on delete cascade,
  tipo      text not null check (tipo in ('etapa','subetapa')),
  codigo    text,
  nome      text not null,
  ordem     int  not null default 0
);

with etapas as (
  insert into obras.wbs_templates (tipo, codigo, nome, ordem) values
    ('etapa','01','Serviços preliminares',1),
    ('etapa','02','Fundações',2),
    ('etapa','03','Estrutura',3),
    ('etapa','04','Alvenaria',4),
    ('etapa','05','Coberta',5),
    ('etapa','06','Hidrossanitárias',6),
    ('etapa','07','Elétricas',7),
    ('etapa','08','Climatização',8),
    ('etapa','09','Esquadrias',9),
    ('etapa','10','Impermeabilização',10),
    ('etapa','11','Revestimentos',11),
    ('etapa','12','Pisos',12),
    ('etapa','13','Forros',13),
    ('etapa','14','Pintura',14),
    ('etapa','15','Marcenaria',15),
    ('etapa','16','Marmoraria',16),
    ('etapa','17','Louças e metais',17),
    ('etapa','18','Iluminação',18),
    ('etapa','19','Automação',19),
    ('etapa','20','Área externa',20),
    ('etapa','21','Limpeza e entrega',21)
  returning id, codigo
)
insert into obras.wbs_templates (parent_id, tipo, codigo, nome, ordem)
select e.id, 'subetapa', e.codigo||'.'||lpad(s.ord::text,2,'0'), s.nome, s.ord
from etapas e
join (values
  ('01',1,'Projetos e documentação'),('01',2,'Canteiro'),('01',3,'Ligações provisórias'),('01',4,'Tapumes e segurança'),('01',5,'Locação'),('01',6,'Limpeza inicial'),
  ('02',1,'Escavação'),('02',2,'Fundação profunda'),('02',3,'Fundação superficial'),('02',4,'Impermeabilização'),('02',5,'Reaterro'),
  ('03',1,'Forma'),('03',2,'Armadura'),('03',3,'Concreto'),('03',4,'Lajes'),('03',5,'Escadas'),('03',6,'Estrutura metálica'),
  ('04',1,'Externa'),('04',2,'Interna'),('04',3,'Vergas e contravergas'),('04',4,'Encunhamento'),
  ('05',1,'Estrutura'),('05',2,'Telhamento'),('05',3,'Impermeabilização'),('05',4,'Calhas'),('05',5,'Rufos'),
  ('06',1,'Água fria'),('06',2,'Água quente'),('06',3,'Esgoto'),('06',4,'Pluviais'),('06',5,'Gás'),('06',6,'Bombas'),('06',7,'Reservatórios'),
  ('07',1,'Infraestrutura'),('07',2,'Cabeamento'),('07',3,'Quadros'),('07',4,'Tomadas'),('07',5,'Interruptores'),('07',6,'Iluminação'),('07',7,'SPDA'),('07',8,'Gerador'),
  ('08',1,'Infraestrutura'),('08',2,'Equipamentos'),('08',3,'Drenos'),('08',4,'Automação'),
  ('09',1,'Alumínio'),('09',2,'PVC'),('09',3,'Madeira'),('09',4,'Vidros'),('09',5,'Ferragens'),
  ('10',1,'Fundação'),('10',2,'Banheiros'),('10',3,'Varandas'),('10',4,'Piscina'),('10',5,'Cobertura'),('10',6,'Áreas molhadas'),
  ('11',1,'Chapisco'),('11',2,'Emboço'),('11',3,'Reboco'),('11',4,'Cerâmico'),('11',5,'Porcelanato'),('11',6,'Pedras naturais'),('11',7,'Especiais'),
  ('12',1,'Interno'),('12',2,'Externo'),('12',3,'Madeira'),('12',4,'Porcelanato'),('12',5,'Pedra natural'),
  ('13',1,'Gesso'),('13',2,'Drywall'),('13',3,'Especiais'),('13',4,'Sancas e cortineiros'),
  ('14',1,'Preparação'),('14',2,'Interna'),('14',3,'Externa'),('14',4,'Esmaltes'),('14',5,'Texturas'),
  ('15',1,'Cozinha'),('15',2,'Quartos'),('15',3,'Closets'),('15',4,'Banheiros'),('15',5,'Home theater'),('15',6,'Painéis'),
  ('16',1,'Cozinha'),('16',2,'Banheiros'),('16',3,'Lavabos'),('16',4,'Escadas'),('16',5,'Área gourmet'),('16',6,'Piscina'),
  ('17',1,'Louças'),('17',2,'Metais'),('17',3,'Cubas'),('17',4,'Chuveiros'),('17',5,'Acessórios'),
  ('18',1,'Luminárias'),('18',2,'Perfis LED'),('18',3,'Spots'),('18',4,'Pendentes'),('18',5,'Externa'),
  ('19',1,'Residencial'),('19',2,'Áudio e vídeo'),('19',3,'Segurança'),('19',4,'Iluminação'),('19',5,'Climatização'),
  ('20',1,'Piscina'),('20',2,'Deck'),('20',3,'Paisagismo'),('20',4,'Irrigação'),('20',5,'Muros'),('20',6,'Calçadas'),('20',7,'Área gourmet'),
  ('21',1,'Limpeza grossa'),('21',2,'Limpeza fina'),('21',3,'Testes'),('21',4,'Comissionamento'),('21',5,'Entrega')
) as s(etapa_codigo, ord, nome) on s.etapa_codigo = e.codigo;

-- ----------------------------------------------------------------------------
-- 4. Versões do orçamento (original congelado -> atualizado) — seção 4, item 6
-- ----------------------------------------------------------------------------
create table obras.budget_versions (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references obras.projects(id) on delete cascade,
  numero       int  not null default 1,
  nome         text not null default 'Orçamento original',
  status       text not null default 'rascunho' check (status in ('rascunho','congelado')),
  is_current   boolean not null default true,
  congelado_em timestamptz,
  created_at   timestamptz not null default now(),
  unique (project_id, numero)
);

-- ----------------------------------------------------------------------------
-- 5. Itens do orçamento (hierárquico) — seção 4, itens 1 e 2
-- ----------------------------------------------------------------------------
create table obras.budget_items (
  id                           uuid primary key default gen_random_uuid(),
  project_id                   uuid not null references obras.projects(id) on delete cascade,
  budget_version_id            uuid references obras.budget_versions(id) on delete set null,
  parent_id                    uuid references obras.budget_items(id) on delete cascade,
  tipo                         text not null check (tipo in ('etapa','subetapa','servico','item','insumo')),
  codigo                       text,
  descricao                    text not null,
  unidade                      text,
  quantidade                   numeric(16,4),
  preco_unitario               numeric(16,4),
  total                        numeric(18,2) generated always as
                                 (round(coalesce(quantidade,0) * coalesce(preco_unitario,0), 2)) stored,
  divisao                      text check (divisao in ('material','mao_obra','equipamento','terceirizado')),
  custo_tipo                   text not null default 'direto' check (custo_tipo in ('direto','indireto')),
  fornecedor_previsto_id       uuid references obras.suppliers(id) on delete set null,
  environment_id               uuid references obras.environments(id) on delete set null,
  cost_center_id               uuid references obras.cost_centers(id) on delete set null,
  observacoes                  text,
  percent_fisico               numeric(5,2) not null default 0 check (percent_fisico between 0 and 100),
  escopo_totalmente_contratado boolean not null default false,
  visivel_cliente              boolean not null default false,  -- portal (Etapa 9)
  ordem                        int not null default 0,
  is_demo                      boolean not null default false,
  created_at                   timestamptz not null default now(),
  updated_at                   timestamptz not null default now()
);
create index on obras.budget_items (project_id);
create index on obras.budget_items (parent_id);
create index on obras.budget_items (budget_version_id);

-- ----------------------------------------------------------------------------
-- 6. Alterações e extras do cliente — seção 4, item 6
--    Só entram no "atualizado" quando status='aprovado'.
--    CORREÇÃO (1): coluna aprovado_por + bc_aprovado_exige_cliente (aprovar
--    exige "aprovado pelo cliente" = true). Sem DELETE (ver políticas e guardas).
-- ----------------------------------------------------------------------------
create table obras.budget_changes (
  id                   uuid primary key default gen_random_uuid(),
  project_id           uuid not null references obras.projects(id) on delete cascade,
  budget_item_id       uuid references obras.budget_items(id) on delete set null,
  tipo                 text not null check (tipo in ('alteracao','extra')),
  descricao            text not null,
  valor_anterior       numeric(18,2) not null default 0,
  valor_novo           numeric(18,2) not null default 0,
  diferenca            numeric(18,2) generated always as (valor_novo - valor_anterior) stored,
  motivo               text,
  responsavel          uuid references auth.users(id) on delete set null,
  status               text not null default 'pendente' check (status in ('pendente','aprovado','recusado')),
  aprovado_por_cliente boolean not null default false,
  aprovado_por         uuid references auth.users(id) on delete set null,
  aprovado_em          timestamptz,
  created_at           timestamptz not null default now(),
  constraint bc_aprovado_exige_cliente check (status <> 'aprovado' or aprovado_por_cliente)
);
create index on obras.budget_changes (project_id);
create index on obras.budget_changes (budget_item_id);

-- ----------------------------------------------------------------------------
-- 7. Contingência por obra — seção 5, item 9
--    CORREÇÃO (2): justificativa obrigatória (não-vazia), valor != 0, e aprovar
--    exige um item do orçamento (uso = transferência para o item).
-- ----------------------------------------------------------------------------
create table obras.contingency (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null unique references obras.projects(id) on delete cascade,
  valor_inicial numeric(18,2) not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table obras.contingency_movements (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references obras.projects(id) on delete cascade,
  budget_item_id uuid references obras.budget_items(id) on delete set null,
  valor          numeric(18,2) not null,
  justificativa  text not null,
  status         text not null default 'pendente' check (status in ('pendente','aprovado','recusado')),
  aprovado_por   uuid references auth.users(id) on delete set null,
  aprovado_em    timestamptz,
  created_at     timestamptz not null default now(),
  constraint cm_justificativa_obrigatoria check (length(btrim(justificativa)) > 0),
  constraint cm_valor_nao_zero            check (valor <> 0),
  constraint cm_aprovado_exige_item       check (status <> 'aprovado' or budget_item_id is not null)
);
create index on obras.contingency_movements (project_id);

-- ----------------------------------------------------------------------------
-- 8. Função: quem edita o orçamento (admin/diretor OU eng/arq DAQUELA obra)
-- ----------------------------------------------------------------------------
create or replace function obras.pode_editar_orcamento(p_project uuid) returns boolean
  language sql stable security definer set search_path = obras, public as $$
  select obras.is_admin() or exists (
    select 1 from obras.project_members
    where project_id = p_project and user_id = auth.uid()
      and role_code in ('engenheiro','arquiteto')
  );
$$;

-- ----------------------------------------------------------------------------
-- 9. CÁLCULO NO BANCO (seção 5) — views com security_invoker (RLS do usuário)
-- ----------------------------------------------------------------------------

-- 9.1 Folhas (itens sem filhos): orçado original, orçado atualizado e % físico.
--     DECISÃO (3): orçado atualizado = total
--       + alterações/extras APROVADOS do item
--       + contingência APROVADA transferida para o item.
create or replace view obras.v_budget_leaf
  with (security_invoker = true) as
select
  bi.id,
  bi.project_id,
  bi.total as orcado_original,
  bi.total
    + coalesce((select sum(bc.diferenca) from obras.budget_changes bc
                where bc.budget_item_id = bi.id and bc.status = 'aprovado'), 0)
    + coalesce((select sum(cm.valor) from obras.contingency_movements cm
                where cm.budget_item_id = bi.id and cm.status = 'aprovado'), 0)
    as orcado_atualizado,
  bi.percent_fisico
from obras.budget_items bi
where not exists (select 1 from obras.budget_items c where c.parent_id = bi.id);

-- 9.2 Consolidação hierárquica: para CADA item (folha ou agrupador) soma suas
--     folhas descendentes. % físico = média ponderada pelo orçado atualizado.
create or replace view obras.v_budget_items
  with (security_invoker = true) as
with recursive anc as (
  select l.id as ancestor_id, l.orcado_original as oo, l.orcado_atualizado as oa, l.percent_fisico as pf
  from obras.v_budget_leaf l
  union all
  select bi.parent_id, a.oo, a.oa, a.pf
  from anc a
  join obras.budget_items bi on bi.id = a.ancestor_id
  where bi.parent_id is not null
)
select
  bi.*,
  coalesce(agg.orcado_original, 0)   as orcado_original,
  coalesce(agg.orcado_atualizado, 0) as orcado_atualizado,
  coalesce(agg.percent_fisico_consolidado, bi.percent_fisico) as percent_fisico_consolidado
from obras.budget_items bi
left join (
  select
    ancestor_id as id,
    round(sum(oo), 2) as orcado_original,
    round(sum(oa), 2) as orcado_atualizado,
    case when sum(oa) > 0 then round(sum(oa * pf) / sum(oa), 2) else 0 end as percent_fisico_consolidado
  from anc
  group by ancestor_id
) agg on agg.id = bi.id;

-- 9.3 Totais por obra + contingência (inicial / utilizada / disponível).
create or replace view obras.v_budget_project
  with (security_invoker = true) as
select
  p.id as project_id,
  coalesce(b.orcado_original, 0)   as orcado_original,
  coalesce(b.orcado_atualizado, 0) as orcado_atualizado,
  coalesce(b.percent_fisico, 0)    as percent_fisico,
  coalesce(c.valor_inicial, 0)                             as contingencia_inicial,
  coalesce(cm.utilizada, 0)                                as contingencia_utilizada,
  coalesce(c.valor_inicial, 0) - coalesce(cm.utilizada, 0) as contingencia_disponivel
from obras.projects p
left join (
  select
    project_id,
    round(sum(orcado_original), 2)   as orcado_original,
    round(sum(orcado_atualizado), 2) as orcado_atualizado,
    case when sum(orcado_atualizado) > 0
         then round(sum(orcado_atualizado * percent_fisico) / sum(orcado_atualizado), 2) else 0 end as percent_fisico
  from obras.v_budget_leaf
  group by project_id
) b on b.project_id = p.id
left join obras.contingency c on c.project_id = p.id
left join (
  select project_id, sum(valor) as utilizada
  from obras.contingency_movements where status = 'aprovado'
  group by project_id
) cm on cm.project_id = p.id;

-- 9.4 Quantitativos por item (seção 4, item 5). Previsto já pronto; os demais
--     (cotado/contratado/comprado/recebido/utilizado) são 0 por enquanto e
--     serão preenchidos via CREATE OR REPLACE nas Etapas 3 e 4.
create or replace view obras.v_budget_item_quant
  with (security_invoker = true) as
select
  bi.id,
  bi.project_id,
  coalesce(bi.quantidade, 0) as previsto,
  0::numeric as cotado,
  0::numeric as contratado,
  0::numeric as comprado,
  0::numeric as recebido,
  0::numeric as utilizado,
  coalesce(bi.quantidade, 0) as restante
from obras.budget_items bi;

-- ----------------------------------------------------------------------------
-- 10. GUARDAS (regras no banco) — triggers BEFORE
-- ----------------------------------------------------------------------------

-- 10.1 Versão congelada não volta a rascunho nem é apagada; congelar grava data.
create or replace function obras.fn_guard_budget_versions() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'congelado' then raise exception 'Orçamento congelado não pode ser apagado.'; end if;
    return old;
  end if;
  if old.status = 'congelado' and new.status <> 'congelado' then
    raise exception 'Orçamento congelado não pode voltar a rascunho.';
  end if;
  if new.status = 'congelado' and old.status <> 'congelado' then
    new.congelado_em := now();
  end if;
  return new;
end $$;

-- 10.2 Com orçamento congelado: item não muda quantidade/preço/posição, não é
--      apagado, e item novo entra com valor zero (o valor vem pelo extra).
create or replace function obras.fn_guard_budget_items() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
declare v_congelado boolean;
begin
  select exists (select 1 from obras.budget_versions v
                 where v.project_id = coalesce(new.project_id, old.project_id)
                   and v.status = 'congelado')
    into v_congelado;
  if not v_congelado then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Orçamento congelado: item não pode ser apagado. Use alteração/extra.';
  elsif tg_op = 'INSERT' then
    if coalesce(new.quantidade,0) * coalesce(new.preco_unitario,0) <> 0 then
      raise exception 'Orçamento congelado: item novo entra com valor zero; o valor vem pelo extra aprovado.';
    end if;
  else
    if new.quantidade is distinct from old.quantidade
       or new.preco_unitario is distinct from old.preco_unitario
       or new.project_id is distinct from old.project_id
       or new.parent_id is distinct from old.parent_id then
      raise exception 'Orçamento congelado: quantidade, preço e posição não mudam. Use alteração/extra.';
    end if;
  end if;
  return new;
end $$;

-- 10.3 Decisão (alteração/extra e contingência): nunca apaga; decidido fica
--      imutável; só administrador/diretor aprova ou recusa; grava aprovado_por
--      e aprovado_em; item escolhido tem de ser da mesma obra.
create or replace function obras.fn_guard_decisao() returns trigger
  language plpgsql security definer set search_path = obras, public as $$
declare v_item_project uuid;
begin
  if tg_op = 'DELETE' then
    raise exception 'Registro não pode ser apagado. Correção = estorno com motivo.';
  end if;
  if tg_op = 'UPDATE' and old.status <> 'pendente' then
    raise exception 'Registro já decidido (%) não pode ser alterado. Correção = estorno com motivo.', old.status;
  end if;
  if new.budget_item_id is not null then
    select project_id into v_item_project from obras.budget_items where id = new.budget_item_id;
    if v_item_project is distinct from new.project_id then
      raise exception 'O item do orçamento pertence a outra obra.';
    end if;
  end if;
  if new.status <> 'pendente' then
    if auth.uid() is not null and not obras.is_admin() then
      raise exception 'Só administrador ou diretor aprova ou recusa.';
    end if;
    new.aprovado_por := coalesce(new.aprovado_por, auth.uid());
    new.aprovado_em  := coalesce(new.aprovado_em, now());
  end if;
  return new;
end $$;

create trigger trg_guard_budget_versions       before delete or update              on obras.budget_versions       for each row execute function obras.fn_guard_budget_versions();
create trigger trg_guard_budget_items          before insert or update or delete    on obras.budget_items          for each row execute function obras.fn_guard_budget_items();
create trigger trg_guard_budget_changes        before insert or update or delete    on obras.budget_changes        for each row execute function obras.fn_guard_decisao();
create trigger trg_guard_contingency_movements before insert or update or delete    on obras.contingency_movements for each row execute function obras.fn_guard_decisao();

-- ----------------------------------------------------------------------------
-- 11. Auditoria (reutiliza obras.fn_audit da Etapa 1). Criada DEPOIS dos seeds
--     para não auditar as linhas de seed de ambientes/WBS.
-- ----------------------------------------------------------------------------
create trigger trg_audit_environments          after insert or update or delete on obras.environments          for each row execute function obras.fn_audit();
create trigger trg_audit_cost_centers          after insert or update or delete on obras.cost_centers          for each row execute function obras.fn_audit();
create trigger trg_audit_wbs_templates         after insert or update or delete on obras.wbs_templates         for each row execute function obras.fn_audit();
create trigger trg_audit_budget_versions       after insert or update or delete on obras.budget_versions       for each row execute function obras.fn_audit();
create trigger trg_audit_budget_items          after insert or update or delete on obras.budget_items          for each row execute function obras.fn_audit();
create trigger trg_audit_budget_changes        after insert or update or delete on obras.budget_changes        for each row execute function obras.fn_audit();
create trigger trg_audit_contingency           after insert or update or delete on obras.contingency           for each row execute function obras.fn_audit();
create trigger trg_audit_contingency_movements after insert or update or delete on obras.contingency_movements for each row execute function obras.fn_audit();

-- ----------------------------------------------------------------------------
-- 12. RLS
--     Leitura: usuário do módulo + membro da obra (catálogos globais: qualquer
--              usuário do módulo). Cliente (portal) entra na Etapa 9.
--     Escrita núcleo do orçamento: obras.pode_editar_orcamento(project_id).
--     Alteração/extra e contingência: INSERT + UPDATE (SEM DELETE) — CORREÇÃO.
--     Catálogos globais (environments/wbs): obras.is_admin().
-- ----------------------------------------------------------------------------
alter table obras.environments           enable row level security;
alter table obras.cost_centers           enable row level security;
alter table obras.wbs_templates          enable row level security;
alter table obras.budget_versions        enable row level security;
alter table obras.budget_items           enable row level security;
alter table obras.budget_changes         enable row level security;
alter table obras.contingency            enable row level security;
alter table obras.contingency_movements  enable row level security;

create policy env_read  on obras.environments  for select to authenticated using (obras.has_obras());
create policy env_write on obras.environments  for all    to authenticated using (obras.is_admin()) with check (obras.is_admin());

create policy wbs_read  on obras.wbs_templates for select to authenticated using (obras.has_obras());
create policy wbs_write on obras.wbs_templates for all    to authenticated using (obras.is_admin()) with check (obras.is_admin());

create policy cc_read  on obras.cost_centers for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy cc_write on obras.cost_centers for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy bv_read  on obras.budget_versions for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy bv_write on obras.budget_versions for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy bi_read  on obras.budget_items for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy bi_write on obras.budget_items for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

-- Alteração/extra: sem DELETE (correção = estorno; guardado por fn_guard_decisao)
create policy bc_read   on obras.budget_changes for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy bc_insert on obras.budget_changes for insert to authenticated
  with check (obras.pode_editar_orcamento(project_id));
create policy bc_update on obras.budget_changes for update to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

create policy cont_read  on obras.contingency for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy cont_write on obras.contingency for all to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

-- Contingência (movimentos): sem DELETE
create policy cm_read   on obras.contingency_movements for select to authenticated
  using (obras.has_obras() and obras.is_member(project_id));
create policy cm_insert on obras.contingency_movements for insert to authenticated
  with check (obras.pode_editar_orcamento(project_id));
create policy cm_update on obras.contingency_movements for update to authenticated
  using (obras.pode_editar_orcamento(project_id)) with check (obras.pode_editar_orcamento(project_id));

commit;

-- ============================================================================
-- NOTAS
-- - "Nada financeiro é apagado": fn_guard_decisao impede DELETE e a edição de
--   registros já decididos em alteração/extra e contingência. Correção = estorno
--   com motivo (novo registro).
-- - Cliente: a leitura pelo portal (visivel_cliente + is_client_of, sem custo
--   interno não autorizado) é adicionada na Etapa 9.
-- ============================================================================
