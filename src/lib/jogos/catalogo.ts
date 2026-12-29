// Jogos do módulo "Jogos Educativos". O código de cada um mora em
// jogos-originais/<id>.html; scripts/jogos/gerar.mjs gera o motor e a página.
export type JogoId = 'brasil' | 'americas'

export interface Jogo {
  id: JogoId
  nome: string
  descricao: string
}

export const JOGOS: Record<JogoId, Jogo> = {
  brasil: {
    id: 'brasil',
    nome: 'Donos do Mapa: Brasil',
    descricao: 'Capitais, biomas e história para conquistar os 26 estados e o Distrito Federal.',
  },
  americas: {
    id: 'americas',
    nome: 'Donos do Mapa: Américas',
    descricao: 'Capitais, línguas, geografia e história para conquistar os 35 países, por terra e por mar.',
  },
}

export const JOGO_ORDER: JogoId[] = ['brasil', 'americas']

export const ehJogo = (x: unknown): x is JogoId => x === 'brasil' || x === 'americas'
