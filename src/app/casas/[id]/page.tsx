import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import CasaDetail from './casa-detail'

export const dynamic = 'force-dynamic'

export type CasaTotais = {
  id: string
  nome: string
  situacao: string
  area_construida: number | null
  custo_terreno: number | null
  aluguel_esperado: number | null
  custo_obra: number
  custo_total: number
  custo_por_m2: number | null
  perc_mao_obra: number | null
  preco_minimo_venda: number
  retorno_aluguel_perc_mes: number | null
  anos_para_pagar: number | null
}

export type EtapaTotais = {
  casa_id: string
  etapa_numero: number
  etapa_nome: string
  status: string
  total_material: number
  total_mao_obra: number
  total_outros: number
  total_etapa: number
}

export type Lancamento = {
  id: string
  data: string
  casa_id: string
  etapa_numero: number
  tipo: string
  descricao: string | null
  valor: number
  recibo_path: string | null
  trabalhador_nome: string | null
  mao_obra_regime: string | null
  dias: number | null
}

export default async function CasaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()

  const [totaisRes, etapasRes, lancRes] = await Promise.all([
    supabase.schema('obras').from('v_casa_totais').select('*').eq('id', id).maybeSingle(),
    supabase.schema('obras').from('v_casa_etapa_totais').select('*').eq('casa_id', id).order('etapa_numero'),
    supabase.schema('obras').from('lancamentos').select('*').eq('casa_id', id).order('data', { ascending: false }),
  ])

  if (!totaisRes.data) notFound()

  return (
    <CasaDetail
      totais={totaisRes.data as CasaTotais}
      etapas={(etapasRes.data ?? []) as EtapaTotais[]}
      lancamentos={(lancRes.data ?? []) as Lancamento[]}
    />
  )
}
