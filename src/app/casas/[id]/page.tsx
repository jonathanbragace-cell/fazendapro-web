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
  percentual_obra: number
}

export type EtapaTotais = {
  casa_id: string
  etapa_numero: number
  etapa_nome: string
  etapa_peso: number
  status: string
  percentual: number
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

export type DiaResumo = {
  id: string
  data: string
  responsavel: string | null
  observacao: string | null
  fotos: { id: string; etapa_numero: number | null; legenda: string | null; url: string | null }[]
  trabs: { id: string; etapa_numero: number; periodo: string; valor: number; nome: string }[]
}

type FotoRow = { id: string; diario_id: string; etapa_numero: number | null; foto_path: string; legenda: string | null }
type TrabRow = { id: string; diario_id: string; etapa_numero: number; periodo: string; valor: number; trabalhador: { nome: string } | null }

export default async function CasaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()

  const [totaisRes, etapasRes, lancRes, diariosRes] = await Promise.all([
    supabase.schema('obras').from('v_casa_totais').select('*').eq('id', id).maybeSingle(),
    supabase.schema('obras').from('v_casa_etapa_totais').select('*').eq('casa_id', id).order('etapa_numero'),
    supabase.schema('obras').from('lancamentos').select('*').eq('casa_id', id).order('data', { ascending: false }),
    supabase.schema('obras').from('diario').select('id, data, responsavel, observacao').eq('casa_id', id).order('data', { ascending: false }),
  ])

  if (!totaisRes.data) notFound()

  const diarios = (diariosRes.data ?? []) as { id: string; data: string; responsavel: string | null; observacao: string | null }[]
  const ids = diarios.map((d) => d.id)

  let fotos: FotoRow[] = []
  let trabs: TrabRow[] = []
  if (ids.length) {
    const [fotosRes, trabsRes] = await Promise.all([
      supabase.schema('obras').from('diario_fotos').select('id, diario_id, etapa_numero, foto_path, legenda').in('diario_id', ids).order('created_at'),
      supabase.schema('obras').from('diario_trabalhadores').select('id, diario_id, etapa_numero, periodo, valor, trabalhador:trabalhador_id(nome)').in('diario_id', ids).order('created_at'),
    ])
    fotos = (fotosRes.data ?? []) as FotoRow[]
    trabs = (trabsRes.data ?? []) as unknown as TrabRow[]
  }

  const urlMap: Record<string, string> = {}
  if (fotos.length) {
    const { data: signed } = await supabase.storage.from('casas').createSignedUrls(fotos.map((f) => f.foto_path), 3600)
    ;(signed ?? []).forEach((s) => { if (s.signedUrl && s.path) urlMap[s.path] = s.signedUrl })
  }

  const dias: DiaResumo[] = diarios.map((d) => ({
    id: d.id,
    data: d.data,
    responsavel: d.responsavel,
    observacao: d.observacao,
    fotos: fotos.filter((f) => f.diario_id === d.id).map((f) => ({
      id: f.id, etapa_numero: f.etapa_numero, legenda: f.legenda, url: urlMap[f.foto_path] ?? null,
    })),
    trabs: trabs.filter((t) => t.diario_id === d.id).map((t) => ({
      id: t.id, etapa_numero: t.etapa_numero, periodo: t.periodo, valor: t.valor, nome: t.trabalhador?.nome ?? 'Trabalhador',
    })),
  })).filter((d) => d.fotos.length > 0 || d.trabs.length > 0 || d.responsavel || d.observacao)

  return (
    <CasaDetail
      totais={totaisRes.data as CasaTotais}
      etapas={(etapasRes.data ?? []) as EtapaTotais[]}
      lancamentos={(lancRes.data ?? []) as Lancamento[]}
      dias={dias}
    />
  )
}
