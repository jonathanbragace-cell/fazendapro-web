// Helpers do módulo Obras (schema Postgres "obras").

export const OBRAS_ACCENT = 'amber'

/** Formata número como moeda BRL. */
export function brl(n: number | null | undefined): string {
  const v = typeof n === 'number' && isFinite(n) ? n : 0
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** Converte string digitada (com vírgula ou ponto) em número. */
export function parseNum(s: string): number {
  if (!s) return 0
  const n = parseFloat(String(s).replace(/\./g, '').replace(',', '.'))
  return isFinite(n) ? n : 0
}

export const STATUS_OBRA: Record<string, string> = {
  planejamento: 'Planejamento',
  em_andamento: 'Em andamento',
  paralisada: 'Paralisada',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
}

export const TIPO_ITEM: Record<string, string> = {
  etapa: 'Etapa',
  subetapa: 'Subetapa',
  servico: 'Serviço',
  item: 'Item',
  insumo: 'Insumo',
}

// Próximo nível natural da hierarquia OBRA → ETAPA → SUBETAPA → SERVIÇO → ITEM → INSUMO
export const TIPO_FILHO: Record<string, string> = {
  etapa: 'subetapa',
  subetapa: 'servico',
  servico: 'item',
  item: 'insumo',
  insumo: 'insumo',
}

// Tipos que são "folha de valor" por natureza (carregam quantidade × preço).
export const TIPO_VALOR = ['item', 'insumo']

export const DIVISAO: Record<string, string> = {
  material: 'Material',
  mao_obra: 'Mão de obra',
  equipamento: 'Equipamento',
  terceirizado: 'Terceirizado',
}

export const TIPO_ALTERACAO: Record<string, string> = {
  alteracao: 'Alteração',
  extra: 'Extra',
}

export const STATUS_DECISAO: Record<string, string> = {
  pendente: 'Pendente',
  aprovado: 'Aprovado',
  recusado: 'Recusado',
}

// ---- Etapa 3 — Suprimentos ------------------------------------------------

export const STATUS_REQUISICAO: Record<string, string> = {
  aberta: 'Aberta',
  cotando: 'Cotando',
  fechada: 'Fechada',
  cancelada: 'Cancelada',
}

export const PRIORIDADE: Record<string, string> = {
  baixa: 'Baixa',
  normal: 'Normal',
  alta: 'Alta',
  urgente: 'Urgente',
}

export const STATUS_COTACAO: Record<string, string> = {
  pendente: 'Pendente',
  escolhida: 'Escolhida',
  recusada: 'Recusada',
}

export const STATUS_PEDIDO: Record<string, string> = {
  rascunho: 'Rascunho',
  emitido: 'Emitido',
  recebido_parcial: 'Recebido parcial',
  recebido: 'Recebido',
  cancelado: 'Cancelado',
}

export const STATUS_ENTREGA: Record<string, string> = {
  parcial: 'Parcial',
  completa: 'Completa',
}

// ---- Etapa 4 — Contratos, aditivos e medições ----------------------------

export const STATUS_CONTRATO: Record<string, string> = {
  rascunho: 'Rascunho',
  ativo: 'Ativo',
  suspenso: 'Suspenso',
  encerrado: 'Encerrado',
  cancelado: 'Cancelado',
}

export const STATUS_MEDICAO: Record<string, string> = {
  rascunho: 'Rascunho',
  conferida: 'Conferida',
  aprovada: 'Aprovada',
  recusada: 'Recusada',
}

/** Nome de exibição do fornecedor. */
export function fornecedorNome(s?: { fantasia?: string | null; razao_social?: string | null } | null): string {
  if (!s) return '—'
  return (s.fantasia?.trim() || s.razao_social?.trim() || '—')
}

/** Formata quantidade pt-BR sem casas desnecessárias. */
export function qtd(n: number | null | undefined): string {
  const v = typeof n === 'number' && isFinite(n) ? n : 0
  return v.toLocaleString('pt-BR', { maximumFractionDigits: 4 })
}
