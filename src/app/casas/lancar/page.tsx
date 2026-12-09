import { createClient } from '@/lib/supabase/server'
import LancarManager from './lancar-manager'

export const dynamic = 'force-dynamic'

export type CasaOpcao = { id: string; nome: string }
export type EtapaOpcao = { numero: number; nome: string }

export default async function LancarPage() {
  const supabase = await createClient()

  const [casasRes, etapasRes] = await Promise.all([
    supabase.schema('obras').from('casas').select('id, nome').order('nome'),
    supabase.schema('obras').from('etapas').select('numero, nome').order('numero'),
  ])

  return (
    <LancarManager
      casas={(casasRes.data ?? []) as CasaOpcao[]}
      etapas={(etapasRes.data ?? []) as EtapaOpcao[]}
      erroInicial={casasRes.error?.message ?? etapasRes.error?.message ?? null}
    />
  )
}
