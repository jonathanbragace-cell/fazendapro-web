import { createClient } from '@/lib/supabase/server'
import CasasManager from './casas-manager'

export const dynamic = 'force-dynamic'

export type CasaResumo = {
  id: string
  nome: string
  situacao: string
  custo_total: number
  preco_minimo_venda: number
}

export default async function CasasPage() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .schema('obras')
    .from('v_casa_totais')
    .select('id, nome, situacao, custo_total, preco_minimo_venda')
    .order('nome')

  return (
    <CasasManager
      casasIniciais={(data ?? []) as CasaResumo[]}
      erroInicial={error?.message ?? null}
    />
  )
}
