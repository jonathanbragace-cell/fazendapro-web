import { createClient } from '@/lib/supabase/server'
import { getUserModulos } from '@/lib/modulos-server'
import { ehJogo } from '@/lib/jogos/catalogo'
import { criaSala, ErroSala, vista } from '@/lib/jogos/salas'
import { bancoSalas, inserirSala } from '@/lib/jogos/salas-db'
import { falha, lerCorpo, ok } from '@/lib/jogos/http'

export const dynamic = 'force-dynamic'

// Criar sala: só quem está logado e tem o módulo Jogos Educativos.
export async function POST(req: Request) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) throw new ErroSala(401, 'Entre no aplicativo para criar uma sala.')
    if (!(await getUserModulos()).includes('jogos'))
      throw new ErroSala(403, 'Seu usuário não tem o módulo Jogos Educativos.')

    const corpo = await lerCorpo(req)
    if (!ehJogo(corpo.jogo)) throw new ErroSala(400, 'Escolha um jogo.')

    const { sala, token } = criaSala(corpo.jogo, user.id, String(corpo.apelido ?? ''))
    await inserirSala(bancoSalas(), sala)
    return ok({ token, sala: vista(sala, 1) }, 201)
  } catch (e) {
    return falha(e)
  }
}
