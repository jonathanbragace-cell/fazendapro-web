-- ============================================================================
-- Correção — expor o schema "obras" na API (PostgREST)
-- ============================================================================
-- PROBLEMA (encontrado no smoke test de 2026-11-30, deploy v199b164):
--   Toda query do app ao schema "obras" falhava com:
--     PGRST106 — Invalid schema: obras
--     hint: Only the following schemas are exposed: public, graphql_public
--   Consequência no cliente/servidor: obras.users e obras.projects retornavam
--   null em silêncio -> isAdmin=false (some o botão "Nova obra") e lista vazia.
--   No banco está tudo certo (RLS, is_admin(), has_obras() = true).
--
-- CAUSA: o schema "obras" não está na lista de schemas expostos do PostgREST.
--   A permissão USAGE já existe para authenticated/anon; falta só EXPOR na API.
--
-- CORREÇÃO RECOMENDADA (mais segura, sem SQL):
--   Dashboard -> Project Settings -> API -> "Exposed schemas" -> adicionar
--   "obras" -> Save. O PostgREST recarrega sozinho.
--
-- ALTERNATIVA EM SQL (equivalente; altera a config do PostgREST e recarrega).
--   Mantém os schemas já expostos e acrescenta "obras".
-- ----------------------------------------------------------------------------
alter role authenticator set pgrst.db_schemas = 'public, graphql_public, obras';
notify pgrst, 'reload config';

-- Conferência (deve voltar a lista incluindo "obras"):
--   show pgrst.db_schemas;   -- (na role authenticator)
-- ============================================================================
