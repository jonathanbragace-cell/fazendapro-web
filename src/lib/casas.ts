// Helpers do módulo Casas (tabelas no schema Postgres "obras").

export const CASAS_ACCENT = 'amber'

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

/** Percentual com 1 casa (ex.: "12,5%"). */
export function perc(n: number | null | undefined): string {
  if (typeof n !== 'number' || !isFinite(n)) return '—'
  return `${n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
}

/** Área em m² (ex.: "120 m²"). */
export function m2(n: number | null | undefined): string {
  if (typeof n !== 'number' || !isFinite(n) || n <= 0) return '—'
  return `${n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m²`
}

/** Quantidade de anos (ex.: "8,3 anos"). */
export function anos(n: number | null | undefined): string {
  if (typeof n !== 'number' || !isFinite(n)) return '—'
  return `${n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} anos`
}

export const SITUACAO: Record<string, string> = {
  em_obra: 'Em obra',
  pronta: 'Pronta',
  alugada: 'Alugada',
  vendida: 'Vendida',
}

export const SITUACAO_COR: Record<string, string> = {
  em_obra: 'bg-amber-100 text-amber-700',
  pronta: 'bg-blue-100 text-blue-700',
  alugada: 'bg-green-100 text-green-700',
  vendida: 'bg-gray-200 text-gray-700',
}

export const STATUS_ETAPA: Record<string, string> = {
  nao_iniciada: 'Não iniciada',
  em_andamento: 'Em andamento',
  concluida: 'Concluída',
}

export const STATUS_ETAPA_COR: Record<string, string> = {
  nao_iniciada: 'bg-gray-100 text-gray-500',
  em_andamento: 'bg-amber-100 text-amber-700',
  concluida: 'bg-green-100 text-green-700',
}

export const TIPO_LANCAMENTO: Record<string, string> = {
  material: 'Material',
  mao_obra: 'Mão de obra',
  outros: 'Outros',
}

export const REGIME: Record<string, string> = {
  diaria: 'Diária',
  empreitada: 'Empreitada',
}

export const PERIODO: Record<string, string> = {
  dia_inteiro: 'Dia inteiro',
  meio_dia: 'Meio dia',
}

/** Fator do valor da diária por período. */
export const PERIODO_FATOR: Record<string, number> = {
  dia_inteiro: 1,
  meio_dia: 0.5,
}

/** Data de hoje no fuso local, como 'YYYY-MM-DD'. */
export function hojeISO(): string {
  const d = new Date()
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 10)
}

/** Formata 'YYYY-MM-DD' como 'DD/MM/AAAA' (sem deslocar o fuso). */
export function dataBR(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-')
  if (!y || !m || !d) return iso
  return `${d}/${m}/${y}`
}

/** Dias trabalhados (ex.: "1 dia", "0,5 dia"). */
export function dias(n: number | null | undefined): string {
  const v = typeof n === 'number' && isFinite(n) ? n : 0
  return `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${v === 1 ? 'dia' : 'dia(s)'}`
}
