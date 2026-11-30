import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { ObrasManager } from './obras-manager'

export const dynamic = 'force-dynamic'

export default async function ObrasHome() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  // Papel no módulo (administrador/diretor podem criar obras e aprovar)
  const { data: me } = await supabase
    .schema('obras')
    .from('users')
    .select('role_code, ativo')
    .eq('id', user.id)
    .maybeSingle()
  const isAdmin = !!me?.ativo && ['administrador', 'diretor'].includes(me?.role_code ?? '')

  const { data: obras } = await supabase
    .schema('obras')
    .from('projects')
    .select('id, nome, cidade, uf, status')
    .order('created_at', { ascending: false })

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="px-4 py-5 max-w-2xl mx-auto">
        <div className="mb-5">
          <h1 className="text-xl font-bold text-gray-900">Obras</h1>
          <p className="text-sm text-gray-400">Administração de obras por regime de administração</p>
        </div>
        <ObrasManager obras={obras ?? []} isAdmin={isAdmin} />
      </div>
    </div>
  )
}
