'use client'

import { useSyncExternalStore } from 'react'

// Leitura do que fica guardado no aparelho (localStorage), sem efeito colateral:
// no servidor devolve null ("ainda não sei"); no aparelho, '' quando não há nada.
const AVISO = 'sala:armazenado'
function grava(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k)
    else localStorage.setItem(k, v)
  } catch {}
  window.dispatchEvent(new Event(AVISO))
}
function assina(f: () => void) {
  window.addEventListener('storage', f)
  window.addEventListener(AVISO, f)
  return () => {
    window.removeEventListener('storage', f)
    window.removeEventListener(AVISO, f)
  }
}
function useArmazenado(k: string): string | null {
  return useSyncExternalStore(
    assina,
    () => {
      try {
        return localStorage.getItem(k) ?? ''
      } catch {
        return ''
      }
    },
    () => null,
  )
}

// O token da sala fica só neste aparelho. É ele que traz o jogador de volta à
// mesma partida se a conexão cair ou a página fechar.
const chave = (codigo: string) => 'sala:' + codigo

export function guardaToken(codigo: string, token: string) {
  grava(chave(codigo), JSON.stringify({ token }))
}

/** Token deste aparelho para a sala: null enquanto não leu, '' se não tem. */
export function useToken(codigo: string): string | null {
  const bruto = useArmazenado(chave(codigo))
  if (bruto === null) return null
  try {
    return JSON.parse(bruto || 'null')?.token ?? ''
  } catch {
    return ''
  }
}

export function apagaToken(codigo: string) {
  grava(chave(codigo), null)
}

// Mesma chave que o jogo usa para o idioma: escolher aqui já vale lá dentro.
const LINGUA = 'donos-do-mapa:idioma'
export type Lingua = 'pt' | 'en'

export function useLingua(): [Lingua, (l: Lingua) => void] {
  const bruto = useArmazenado(LINGUA)
  let l: Lingua = 'pt'
  try {
    if (JSON.parse(bruto || 'null') === 'en') l = 'en'
  } catch {}
  return [l, (x: Lingua) => grava(LINGUA, JSON.stringify(x))]
}

export const NOMES_JOGO: Record<string, Record<Lingua, string>> = {
  brasil: { pt: 'Donos do Mapa: Brasil', en: 'Map Masters: Brazil' },
  americas: { pt: 'Donos do Mapa: Américas', en: 'Map Masters: The Americas' },
}

export const TXT = {
  pt: {
    entrar: 'Entrar numa sala',
    codigo: 'Código da sala',
    apelido: 'Seu apelido',
    dicaApelido: 'Use um apelido, não o seu nome completo.',
    entrarBotao: 'Entrar',
    entrando: 'Entrando…',
    idioma: 'Idioma neste aparelho',
    sala: 'Sala',
    passeCodigo: 'Passe este código para quem vai jogar:',
    jogadores: 'Jogadores',
    voce: 'você',
    anfitriao: 'quem criou',
    tirar: 'Tirar',
    comecar: 'Começar a partida',
    comecando: 'Começando…',
    faltam: 'Precisa de pelo menos 2 jogadores.',
    esperando: 'Esperando quem criou a sala começar a partida…',
    jogando: 'A partida desta sala está acontecendo.',
    voltarPartida: 'Voltar para a partida',
    sair: 'Sair da sala',
    naoAchou: 'Não achamos essa sala. Ela pode ter vencido.',
    carregando: 'Abrindo a sala…',
    semRede: 'Sem conexão. Tentando de novo…',
    erro: 'Não deu certo. Tente de novo.',
    motivos: {
      apelido: 'Escolha um apelido.',
      repetido: 'Esse apelido já está na sala. Escolha outro.',
      cheia: 'A sala está cheia (6 jogadores).',
      comecou: 'A partida desta sala já começou.',
      naoachou: 'Não achamos essa sala. Confira o código.',
    },
  },
  en: {
    entrar: 'Join a room',
    codigo: 'Room code',
    apelido: 'Your nickname',
    dicaApelido: 'Use a nickname, not your full name.',
    entrarBotao: 'Join',
    entrando: 'Joining…',
    idioma: 'Language on this device',
    sala: 'Room',
    passeCodigo: 'Share this code with the players:',
    jogadores: 'Players',
    voce: 'you',
    anfitriao: 'host',
    tirar: 'Remove',
    comecar: 'Start the game',
    comecando: 'Starting…',
    faltam: 'You need at least 2 players.',
    esperando: 'Waiting for the host to start the game…',
    jogando: 'The game in this room is under way.',
    voltarPartida: 'Back to the game',
    sair: 'Leave the room',
    naoAchou: 'We could not find this room. It may have expired.',
    carregando: 'Opening the room…',
    semRede: 'No connection. Trying again…',
    erro: 'That did not work. Try again.',
    motivos: {
      apelido: 'Choose a nickname.',
      repetido: 'That nickname is already in the room. Choose another.',
      cheia: 'The room is full (6 players).',
      comecou: 'The game in this room has already started.',
      naoachou: 'We could not find this room. Check the code.',
    },
  },
} as const

/** Mensagem de erro da API no idioma do aparelho. */
export function msgErro(l: Lingua, d: { motivo?: string; erro?: string } | null): string {
  const m = TXT[l].motivos as Record<string, string>
  if (d?.motivo && m[d.motivo]) return m[d.motivo]
  return l === 'pt' && d?.erro ? d.erro : TXT[l].erro
}
