import { createClient } from '@/lib/supabase/server'
import DiarioManager from './diario-manager'

export const dynamic = 'force-dynamic'

export type CasaOpcao = { id: string; nome: string }
export type TrabalhadorOpcao = { id: string; nome: string; funcao: string | null; valor_diaria: number }
export type EtapaOpcao = { numero: number; nome: string }

export default async function DiarioPage() {
  const supabase = await createClient()

  const [casasRes, trabRes, etapasRes] = await Promise.all([
    supabase.schema('obras').from('casas').select('id, nome').order('nome'),
    supabase
      .schema('obras')
      .from('trabalhadores')
      .select('id, nome, funcao, valor_diaria')
      .eq('ativo', true)
      .order('nome'),
    supabase.schema('obras').from('etapas').select('numero, nome').order('numero'),
  ])

  return (
    <DiarioManager
      casas={(casasRes.data ?? []) as CasaOpcao[]}
      trabalhadores={(trabRes.data ?? []) as TrabalhadorOpcao[]}
      etapas={(etapasRes.data ?? []) as EtapaOpcao[]}
      erroInicial={casasRes.error?.message ?? etapasRes.error?.message ?? null}
    />
  )
}
