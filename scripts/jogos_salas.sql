-- ============================================================================
-- Módulo JOGOS EDUCATIVOS — salas para jogar à distância
-- ============================================================================
-- Este script:
--   1. Acrescenta o módulo 'jogos' em public.usuario_modulos (CHECK). Fazenda e
--      Casas continuam como estão.
--   2. Cria public.jogo_salas: uma linha por sala, com a partida inteira (S).
--
-- Isolamento (as salas são de crianças, sem conta):
--   - RLS ligado e NENHUMA política: anon e authenticated não leem nem gravam
--     nada pela API do Supabase. Só o servidor do app, com a service role, mexe
--     nesta tabela, e só pelas rotas /api/jogos/salas e /api/sala/*.
--   - Quem entra pelo código não ganha login nem sessão do Supabase: só um token
--     da sala, guardado no aparelho. Aqui fica só o hash dele.
--   - Dado de criança: só o apelido. Sem idade, sem foto, sem conversa.
--   - A sala vence 12 horas depois da última jogada e é apagada pelo próprio app.
--
-- Requer SUPABASE_SERVICE_ROLE_KEY no Vercel (a mesma usada em Usuários).
--
-- NÃO APLICAR AINDA. Commit primeiro; aplicar só após aviso.
-- ============================================================================

begin;

-- 1. Módulo 'jogos'
alter table public.usuario_modulos drop constraint if exists usuario_modulos_modulo_check;
alter table public.usuario_modulos
  add constraint usuario_modulos_modulo_check
  check (modulo = any (array['fazenda'::text, 'casas'::text, 'jogos'::text]));

-- 2. Salas
create table if not exists public.jogo_salas (
  codigo        text primary key check (codigo ~ '^[A-Z0-9]{6}$'),
  jogo          text not null check (jogo in ('brasil', 'americas')),
  criado_por    uuid not null references auth.users (id) on delete cascade,
  status        text not null default 'espera' check (status in ('espera', 'jogando')),
  jogadores     jsonb not null default '[]'::jsonb,  -- [{apelido, token(hash)}], em ordem de lugar
  partida       jsonb,                               -- o objeto S do jogo
  versao        integer not null default 0,          -- sobe a cada mudança; trava jogadas simultâneas
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  expira_em     timestamptz not null default now() + interval '12 hours'
);

create index if not exists jogo_salas_expira_em_idx on public.jogo_salas (expira_em);

alter table public.jogo_salas enable row level security;
-- Sem políticas de propósito. E nenhum privilégio para os papéis da API:
revoke all on table public.jogo_salas from anon, authenticated;

commit;
