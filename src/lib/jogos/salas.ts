// Regras da SALA (não do jogo): quem entra, quem começa e de quem é a vez.
// Sem banco e sem rede, para dar para testar sozinho. As regras do jogo são do
// motor: aqui só se chama joga(S, ação) quando a ação é de quem está na vez.
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import type { JogoId } from './catalogo'
import type { MotorJogo } from './motores/brasil'

export const MIN_JOGADORES = 2
export const MAX_JOGADORES = 6
export const MAX_APELIDO = 14 // o mesmo limite do campo de nome do jogo

type Partida = Record<string, unknown> & { n: number; vez: number; fase: string; q?: unknown }

export interface Jogador {
  apelido: string
  token: string // hash do token; o token mesmo só fica no aparelho
}

export interface Sala {
  codigo: string
  jogo: JogoId
  criado_por: string
  status: 'espera' | 'jogando'
  jogadores: Jogador[] // a ordem é a dos lugares na partida; o primeiro é o anfitrião
  partida: Partida | null
  versao: number
}

/** O que o aparelho de um jogador recebe. Só apelidos e a partida. */
export interface VistaSala {
  codigo: string
  jogo: JogoId
  status: Sala['status']
  jogadores: string[]
  eu: number // lugar deste aparelho na partida (1 a 6)
  anfitriao: boolean
  versao: number
  partida: Partida | null
}

export type Motivo = 'apelido' | 'repetido' | 'cheia' | 'comecou' | 'naoachou'

export class ErroSala extends Error {
  status: number
  motivo?: Motivo
  constructor(status: number, message: string, motivo?: Motivo) {
    super(message)
    this.status = status
    this.motivo = motivo
  }
}

// ---------------------------------------------------------------------------
// Código, token e apelido
// ---------------------------------------------------------------------------
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // sem 0/O, 1/I/L: fácil de ditar para criança

export function novoCodigo(): string {
  const b = randomBytes(6)
  return Array.from(b, (x) => LETRAS[x % LETRAS.length]).join('')
}

export function normalizaCodigo(x: unknown): string {
  return typeof x === 'string' ? x.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) : ''
}

export const novoToken = () => randomBytes(24).toString('base64url')
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex')

export function lugarDoToken(sala: Sala, token: string | null): number {
  if (!token) return 0
  const h = Buffer.from(hashToken(token))
  const i = sala.jogadores.findIndex((j) => {
    const x = Buffer.from(j.token)
    return x.length === h.length && timingSafeEqual(x, h)
  })
  return i + 1 // 0 = não está na sala
}

/** Só o apelido: sem controle, sem sinais de HTML, espaços simples, até 14 letras. */
export function limpaApelido(x: unknown): string {
  if (typeof x !== 'string') return ''
  return Array.from(
    x
      .normalize('NFKC')
      .replace(/[\p{C}<>"'`&\\]/gu, '')
      .replace(/\s+/g, ' ')
      .trim(),
  )
    .slice(0, MAX_APELIDO)
    .join('')
    .trim()
}

const mesmo = (a: string, b: string) =>
  a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }) === 0

// ---------------------------------------------------------------------------
// Sala
// ---------------------------------------------------------------------------
export function criaSala(jogo: JogoId, criadoPor: string, apelido: string) {
  const nome = limpaApelido(apelido)
  if (!nome) throw new ErroSala(400, 'Escolha um apelido.', 'apelido')
  const token = novoToken()
  const sala: Sala = {
    codigo: novoCodigo(),
    jogo,
    criado_por: criadoPor,
    status: 'espera',
    jogadores: [{ apelido: nome, token: hashToken(token) }],
    partida: null,
    versao: 0,
  }
  return { sala, token }
}

export function entra(sala: Sala, apelido: string) {
  const nome = limpaApelido(apelido)
  if (!nome) throw new ErroSala(400, 'Escolha um apelido.', 'apelido')
  if (sala.status !== 'espera') throw new ErroSala(409, 'A partida desta sala já começou.', 'comecou')
  if (sala.jogadores.length >= MAX_JOGADORES) throw new ErroSala(409, 'A sala está cheia (6 jogadores).', 'cheia')
  if (sala.jogadores.some((j) => mesmo(j.apelido, nome)))
    throw new ErroSala(409, 'Esse apelido já está na sala. Escolha outro.', 'repetido')
  const token = novoToken()
  sala.jogadores.push({ apelido: nome, token: hashToken(token) })
  return { token }
}

const TIPOS_ACAO = new Set([
  'turno', 'responde', 'seguir', 'coloca', 'desfaz', 'atacar', 'toca', 'trocar',
  'rolar', 'ateofim', 'qtd', 'ocupar', 'fimataque', 'mover', 'passar',
])

/** Só passa adiante os campos que o jogo usa, com o tipo certo. */
export function limpaAcao(x: unknown): Record<string, unknown> | null {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null
  const a = x as Record<string, unknown>
  if (typeof a.t !== 'string' || !TIPOS_ACAO.has(a.t)) return null
  const out: Record<string, unknown> = { t: a.t }
  if ('s' in a) {
    if (typeof a.s !== 'string' || !/^[A-Za-z]{1,8}$/.test(a.s)) return null
    out.s = a.s
  }
  if ('n' in a) {
    if (typeof a.n !== 'number' || !Number.isInteger(a.n) || a.n < -1 || a.n > 999) return null
    out.n = a.n
  }
  if ('op' in a) {
    const ok =
      (typeof a.op === 'string' && /^[A-Za-z0-9_-]{1,12}$/.test(a.op)) ||
      (typeof a.op === 'number' && Number.isInteger(a.op) && a.op >= 0 && a.op < 10)
    if (!ok) return null
    out.op = a.op
  }
  return out
}

export type Pedido =
  | { t: 'comecar' }
  | { t: 'remover'; i: number }
  | { t: 'sair' }
  | { t: 'denovo' }
  | { t: 'jogada'; a: unknown; v?: number }

/**
 * Aplica um pedido de quem está no lugar `eu`. Devolve true se a sala mudou.
 * Lança ErroSala quando o pedido não cabe.
 */
export function aplica(sala: Sala, eu: number, pedido: Pedido, m: MotorJogo): boolean {
  if (!eu) throw new ErroSala(401, 'Você não está nesta sala.')
  const anfitriao = eu === 1
  const novaPartida = () =>
    m.novaPartida(
      'rede',
      sala.jogadores.map((j) => j.apelido),
      sala.jogadores.map(() => 10), // nível médio para todos
    ) as Partida

  switch (pedido?.t) {
    case 'comecar': {
      if (!anfitriao) throw new ErroSala(403, 'Só quem criou a sala começa a partida.')
      if (sala.status !== 'espera') return false
      if (sala.jogadores.length < MIN_JOGADORES) throw new ErroSala(409, 'Precisa de pelo menos 2 jogadores.')
      sala.partida = novaPartida()
      sala.status = 'jogando'
      return true
    }
    case 'remover': {
      if (!anfitriao) throw new ErroSala(403, 'Só quem criou a sala tira jogadores.')
      if (sala.status !== 'espera') throw new ErroSala(409, 'A partida já começou.')
      const i = Number(pedido.i)
      if (!Number.isInteger(i) || i < 2 || i > sala.jogadores.length) return false
      sala.jogadores.splice(i - 1, 1)
      return true
    }
    case 'sair': {
      if (anfitriao || sala.status !== 'espera') return false
      sala.jogadores.splice(eu - 1, 1)
      return true
    }
    case 'denovo': {
      if (!anfitriao) throw new ErroSala(403, 'Só quem criou a sala começa outra partida.')
      if (sala.status !== 'jogando' || sala.partida?.fase !== 'fim') return false
      sala.partida = novaPartida()
      return true
    }
    case 'jogada': {
      const S = sala.partida
      if (sala.status !== 'jogando' || !S) throw new ErroSala(409, 'A partida não começou.')
      if (typeof pedido.v === 'number' && pedido.v !== sala.versao)
        throw new ErroSala(409, 'A partida andou. Veja a jogada mais nova.')
      if (S.fase === 'fim') return false
      if (S.vez !== eu) throw new ErroSala(403, 'Não é a sua vez.')
      const a = limpaAcao(pedido.a)
      if (!a) throw new ErroSala(400, 'Jogada inválida.')
      const copia = structuredClone(S)
      let mudou = false
      try {
        mudou = m.joga(copia, a)
      } catch {
        mudou = false // o motor recusa jogadas impossíveis lançando erro
      }
      if (mudou) sala.partida = copia
      return mudou
    }
    default:
      throw new ErroSala(400, 'Pedido inválido.')
  }
}

/**
 * O que vai para o aparelho. Enquanto a pergunta não foi respondida, a resposta
 * certa não sai do servidor: no lugar dela vai uma das opções (a tela só mostra a
 * certa depois da resposta, quando ela já vem de verdade).
 */
export function vista(sala: Sala, eu: number): VistaSala {
  let partida = sala.partida
  const q = partida?.q as { ganho: unknown; opcoes: unknown[]; certa: unknown } | null | undefined
  if (partida && q && q.ganho === null) {
    partida = { ...partida, q: { ...q, certa: q.opcoes[0] } }
  }
  return {
    codigo: sala.codigo,
    jogo: sala.jogo,
    status: sala.status,
    jogadores: sala.jogadores.map((j) => j.apelido),
    eu,
    anfitriao: eu === 1,
    versao: sala.versao,
    partida,
  }
}
