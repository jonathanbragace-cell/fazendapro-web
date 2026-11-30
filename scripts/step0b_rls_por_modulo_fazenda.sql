-- ============================================================================
-- Etapa 0b — Reforço de RLS por módulo (schema public / módulo FAZENDA)
-- ============================================================================
-- Objetivo: cada política das tabelas da fazenda passa a exigir TAMBÉM
--           public.has_modulo('fazenda'). Assim, usuário sem o módulo liberado
--           não acessa os dados da fazenda nem pelo banco (RLS), não só na tela.
--
-- Natureza: ADITIVO. Nenhum DROP/DELETE. ALTER POLICY mantém nome, comando (ALL)
--           e papel (authenticated/public) idênticos; só acrescenta a exigência
--           do módulo à expressão USING/WITH CHECK.
--
-- Impacto nos usuários atuais: NENHUM. Os 4 usuários têm o módulo 'fazenda',
--           então has_modulo('fazenda') = true, exatamente o acesso de hoje.
--
-- Exceção profiles: usa (id = auth.uid() OR has_modulo('fazenda')) para que um
--           usuário só de Obras ainda consiga ler/gravar o PRÓPRIO perfil e logar.
--           (coluna de ligação com auth.users em public.profiles = "id")
--
-- has_modulo(text) é STABLE SECURITY DEFINER (owner postgres) -> lê
-- public.usuario_modulos bypassando RLS -> sem recursão de RLS.
--
-- Aplicado em produção em 2026-11-29 via execute_sql (BEGIN/COMMIT atômico).
-- ============================================================================

begin;

-- 22 tabelas no padrão auth_all (TO authenticated, antes USING true / CHECK true)
alter policy auth_all on public.animais                  using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.calendario_sanitario     using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.categoria_historico      using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.estoque                  using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.fazendas                 using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.financeiro               using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.financeiro_categorias    using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.financeiro_pagamentos    using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.historico_lote           using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.lote_animais_comerciais  using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.lote_despesas            using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.lotes                    using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.pastejo                  using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.pastos                   using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.pesagens                 using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.racas                    using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.reproducao               using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.rocas                    using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.sanitario                using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.silagem                  using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));
alter policy auth_all on public.silagem_custos           using (public.has_modulo('fazenda')) with check (public.has_modulo('fazenda'));

-- profiles: exceção para o usuário ler/gravar o próprio perfil (login de quem é só Obras)
alter policy auth_all on public.profiles
  using ((id = auth.uid()) or public.has_modulo('fazenda'))
  with check ((id = auth.uid()) or public.has_modulo('fazenda'));

-- 2 tabelas fora do padrão — condição existente preservada + condição do módulo
alter policy animal_eventos_auth on public.animal_eventos
  using ((auth.role() = 'authenticated') and public.has_modulo('fazenda'))
  with check ((auth.role() = 'authenticated') and public.has_modulo('fazenda'));

alter policy lote_venda_animais_all on public.lote_venda_animais
  using (public.has_modulo('fazenda'))
  with check (public.has_modulo('fazenda'));

commit;

-- ============================================================================
-- ROLLBACK (usar só se alguma tela da fazenda quebrar) — devolve ao estado atual
-- ============================================================================
-- begin;
-- alter policy auth_all on public.animais                  using (true) with check (true);
-- alter policy auth_all on public.calendario_sanitario     using (true) with check (true);
-- alter policy auth_all on public.categoria_historico      using (true) with check (true);
-- alter policy auth_all on public.estoque                  using (true) with check (true);
-- alter policy auth_all on public.fazendas                 using (true) with check (true);
-- alter policy auth_all on public.financeiro               using (true) with check (true);
-- alter policy auth_all on public.financeiro_categorias    using (true) with check (true);
-- alter policy auth_all on public.financeiro_pagamentos    using (true) with check (true);
-- alter policy auth_all on public.historico_lote           using (true) with check (true);
-- alter policy auth_all on public.lote_animais_comerciais  using (true) with check (true);
-- alter policy auth_all on public.lote_despesas            using (true) with check (true);
-- alter policy auth_all on public.lotes                    using (true) with check (true);
-- alter policy auth_all on public.pastejo                  using (true) with check (true);
-- alter policy auth_all on public.pastos                   using (true) with check (true);
-- alter policy auth_all on public.pesagens                 using (true) with check (true);
-- alter policy auth_all on public.profiles                 using (true) with check (true);
-- alter policy auth_all on public.racas                    using (true) with check (true);
-- alter policy auth_all on public.reproducao               using (true) with check (true);
-- alter policy auth_all on public.rocas                    using (true) with check (true);
-- alter policy auth_all on public.sanitario                using (true) with check (true);
-- alter policy auth_all on public.silagem                  using (true) with check (true);
-- alter policy auth_all on public.silagem_custos           using (true) with check (true);
-- alter policy animal_eventos_auth on public.animal_eventos
--   using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
-- alter policy lote_venda_animais_all on public.lote_venda_animais
--   using (true) with check (true);
-- commit;
