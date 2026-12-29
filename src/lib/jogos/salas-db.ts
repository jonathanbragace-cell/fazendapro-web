import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { ErroSala, novoCodigo, type Sala } from './salas'

// A tabela public.jogo_salas não tem política de RLS: só a service role, aqui no
// servidor, lê e grava. Nada dela chega ao aparelho sem passar por vista().
const VIDA_HORAS = 12
const COLUNAS = 'codigo, jogo, criado_por, status, jogadores, partida, versao'

export function bancoSalas(): SupabaseClient {
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!chave) throw new ErroSala(503, 'Salas indisponíveis: falta SUPABASE_SERVICE_ROLE_KEY no servidor.')
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, chave, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

const expira = () => new Date(Date.now() + VIDA_HORAS * 3600_000).toISOString()

export async function lerSala(db: SupabaseClient, codigo: string): Promise<Sala | null> {
  if (!/^[A-Z0-9]{6}$/.test(codigo)) return null
  const { data, error } = await db
    .from('jogo_salas')
    .select(COLUNAS)
    .eq('codigo', codigo)
    .gt('expira_em', new Date().toISOString())
    .maybeSingle()
  if (error) throw new ErroSala(500, 'Não deu para abrir a sala agora.')
  return (data as Sala | null) ?? null
}

/** Grava só se ninguém gravou antes (versão igual). Devolve false se perdeu a vez. */
export async function gravarSala(db: SupabaseClient, sala: Sala, versaoLida: number): Promise<boolean> {
  const { data, error } = await db
    .from('jogo_salas')
    .update({
      status: sala.status,
      jogadores: sala.jogadores,
      partida: sala.partida,
      versao: versaoLida + 1,
      atualizado_em: new Date().toISOString(),
      expira_em: expira(),
    })
    .eq('codigo', sala.codigo)
    .eq('versao', versaoLida)
    .select('versao')
  if (error) throw new ErroSala(500, 'Não deu para salvar a jogada agora.')
  if (!data?.length) return false
  sala.versao = versaoLida + 1
  return true
}

export async function inserirSala(db: SupabaseClient, sala: Sala): Promise<void> {
  // Aproveita para apagar salas vencidas: o apelido das crianças não fica guardado.
  await db.from('jogo_salas').delete().lt('expira_em', new Date().toISOString())
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const { error } = await db.from('jogo_salas').insert({ ...sala, expira_em: expira() })
    if (!error) return
    if (error.code !== '23505') throw new ErroSala(500, 'Não deu para criar a sala agora.')
    sala.codigo = novoCodigo() // código repetido: sorteia outro
  }
  throw new ErroSala(500, 'Não deu para criar a sala agora.')
}
