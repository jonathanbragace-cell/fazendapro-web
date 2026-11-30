import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { ObrasManager } from './obras-manager'

export const dynamic = 'force-dynamic'

export default async function ObrasHome() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  // Papel no módulo (administrador/diretor podem criar obras e aprovar)
  const { data: me, error: meErr } = await supabase
    .schema('obras')
    .from('users')
    .select('role_code, ativo')
    .eq('id', user.id)
    .maybeSingle()
  const isAdmin = !!me?.ativo && ['administrador', 'diretor'].includes(me?.role_code ?? '')

  const { data: obras, error: obrasErr } = await supabase
    .schema('obras')
    .from('projects')
    .select('id, nome, cidade, uf, status')
    .order('created_at', { ascending: false })

  // Erro na consulta ao schema "obras" não pode ficar escondido: a tela fica
  // vazia sem explicar e some o botão "Nova obra". Mostra a mensagem do banco.
  const erro = meErr ?? obrasErr

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="px-4 py-5 max-w-2xl mx-auto">
        <div className="mb-5">
          <h1 className="text-xl font-bold text-gray-900">Obras</h1>
          <p className="text-sm text-gray-400">Administração de obras por regime de administração</p>
        </div>
        {erro && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
            <p className="font-semibold">Não foi possível carregar as obras.</p>
            <p className="mt-0.5 break-words">{erro.message}</p>
            {erro.code && <p className="mt-0.5 text-red-400">Código: {erro.code}</p>}
          </div>
        )}
        <ObrasManager obras={obras ?? []} isAdmin={isAdmin} />
      </div>
    </div>
  )
}
