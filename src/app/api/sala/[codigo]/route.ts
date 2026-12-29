import { aplica, ErroSala, lugarDoToken, normalizaCodigo, vista, type Pedido } from '@/lib/jogos/salas'
import { bancoSalas, gravarSala, lerSala } from '@/lib/jogos/salas-db'
import { motor } from '@/lib/jogos/motor'
import { falha, lerCorpo, ok } from '@/lib/jogos/http'

export const dynamic = 'force-dynamic'

// Cada aparelho se identifica só pelo token da sala, no cabeçalho x-sala-token.
// Estas rotas leem e gravam só a linha da própria sala: nada mais do aplicativo.

async function abre(codigoBruto: string, req: Request) {
  const db = bancoSalas()
  const sala = await lerSala(db, normalizaCodigo(codigoBruto))
  if (!sala) throw new ErroSala(404, 'Sala não encontrada ou vencida.')
  const eu = lugarDoToken(sala, req.headers.get('x-sala-token'))
  if (!eu) throw new ErroSala(401, 'Você não está nesta sala.')
  return { db, sala, eu }
}

// Estado da sala. Com ?v=<versão> igual à atual, responde só {mesma: true}.
export async function GET(req: Request, { params }: { params: Promise<{ codigo: string }> }) {
  try {
    const { codigo } = await params
    const { sala, eu } = await abre(codigo, req)
    const v = new URL(req.url).searchParams.get('v')
    if (v !== null && Number(v) === sala.versao) return ok({ mesma: true, versao: sala.versao })
    return ok({ sala: vista(sala, eu) })
  } catch (e) {
    return falha(e)
  }
}

// Pedidos: começar, tirar jogador, sair, jogar de novo e as jogadas.
// O servidor confere se é a vez de quem pediu e roda joga(S, ação).
export async function POST(req: Request, { params }: { params: Promise<{ codigo: string }> }) {
  try {
    const { codigo } = await params
    const pedido = (await lerCorpo(req)) as unknown as Pedido
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      const { db, sala, eu } = await abre(codigo, req)
      const lida = sala.versao
      let mudou: boolean
      try {
        mudou = aplica(sala, eu, pedido, motor(sala.jogo))
      } catch (e) {
        // jogada fora da vez ou de versão velha: devolve o estado atual junto
        if (e instanceof ErroSala && (e.status === 403 || e.status === 409) && pedido?.t === 'jogada') {
          const atual = await lerSala(db, sala.codigo)
          return ok({ erro: e.message, sala: atual ? vista(atual, eu) : null }, e.status)
        }
        throw e
      }
      if (!mudou) return ok({ sala: vista(sala, eu) })
      if (await gravarSala(db, sala, lida)) return ok({ sala: vista(sala, eu) })
      // Outro aparelho gravou junto. Jogada com versão vai falhar na releitura (409);
      // pedidos da sala são refeitos sobre o estado novo.
    }
    throw new ErroSala(409, 'A sala está movimentada. Tente de novo.')
  } catch (e) {
    return falha(e)
  }
}
