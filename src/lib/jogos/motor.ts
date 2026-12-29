import criaBrasil from './motores/brasil'
import criaAmericas from './motores/americas'
import type { MotorJogo } from './motores/brasil'
import type { JogoId } from './catalogo'

// Um motor por jogo, criado uma vez por processo. O motor só guarda os dados do
// mapa; a partida inteira vem e volta no objeto S.
const cache = new Map<JogoId, MotorJogo>()
const fabricas: Record<JogoId, () => MotorJogo> = { brasil: criaBrasil, americas: criaAmericas }

export function motor(id: JogoId): MotorJogo {
  let m = cache.get(id)
  if (!m) {
    m = fabricas[id]()
    cache.set(id, m)
  }
  return m
}

// Nível médio de perguntas: o jogo sorteia o nível pela "idade" de cada jogador,
// e 10 anos é o meio. A idade não é perguntada a ninguém.
export const IDADE_NIVEL_MEDIO = 10
