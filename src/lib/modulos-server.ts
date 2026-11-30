import { createClient } from '@/lib/supabase/server'
import type { ModuloId } from './modulos'

/**
 * Retorna os módulos que o usuário logado pode acessar.
 * Lê public.usuario_modulos (RLS garante que cada um só vê os próprios).
 */
export async function getUserModulos(): Promise<ModuloId[]> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return []

  const { data } = await supabase
    .from('usuario_modulos')
    .select('modulo')
    .eq('user_id', user.id)

  return (data ?? []).map((r) => r.modulo as ModuloId)
}
