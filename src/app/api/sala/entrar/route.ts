import { entra, ErroSala, normalizaCodigo, vista } from '@/lib/jogos/salas'
import { bancoSalas, gravarSala, lerSala } from '@/lib/jogos/salas-db'
import { falha, lerCorpo, ok } from '@/lib/jogos/http'

export const dynamic = 'force-dynamic'

// Entrar numa sala: só o código e um apelido. Sem cadastro e sem login.
export async function POST(req: Request) {
  try {
    const corpo = await lerCorpo(req)
    const codigo = normalizaCodigo(corpo.codigo)
    const db = bancoSalas()
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      const sala = await lerSala(db, codigo)
      if (!sala) throw new ErroSala(404, 'Não achamos essa sala. Confira o código.', 'naoachou')
      const lida = sala.versao
      const { token } = entra(sala, String(corpo.apelido ?? ''))
      if (await gravarSala(db, sala, lida)) {
        return ok({ token, sala: vista(sala, sala.jogadores.length) }, 201)
      }
      // alguém entrou junto: lê de novo e tenta outra vez
    }
    throw new ErroSala(409, 'A sala está movimentada. Tente de novo.')
  } catch (e) {
    return falha(e)
  }
}
