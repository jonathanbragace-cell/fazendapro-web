import { createClient } from '@/lib/supabase/server'
import TrabalhadoresManager from './trabalhadores-manager'

export const dynamic = 'force-dynamic'

export type Trabalhador = {
  id: string
  nome: string
  funcao: string | null
  valor_diaria: number
  ativo: boolean
}

export default async function TrabalhadoresPage() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .schema('obras')
    .from('trabalhadores')
    .select('id, nome, funcao, valor_diaria, ativo')
    .order('ativo', { ascending: false })
    .order('nome')

  return (
    <TrabalhadoresManager
      iniciais={(data ?? []) as Trabalhador[]}
      erroInicial={error?.message ?? null}
    />
  )
}
