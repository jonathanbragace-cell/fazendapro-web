import { createClient } from '@/lib/supabase/server'
import { redirect, notFound } from 'next/navigation'
import { ObraDetail } from './obra-detail'

export const dynamic = 'force-dynamic'

export default async function ObraPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: obra } = await supabase
    .schema('obras')
    .from('projects')
    .select('id, nome, cidade, uf, status')
    .eq('id', id)
    .maybeSingle()
  if (!obra) notFound()

  const { data: me } = await supabase
    .schema('obras')
    .from('users')
    .select('role_code, ativo')
    .eq('id', user.id)
    .maybeSingle()
  const isAdmin = !!me?.ativo && ['administrador', 'diretor'].includes(me?.role_code ?? '')

  // Pode editar o orçamento: admin/diretor OU engenheiro/arquiteto DESTA obra.
  const { data: member } = await supabase
    .schema('obras')
    .from('project_members')
    .select('role_code')
    .eq('project_id', id)
    .eq('user_id', user.id)
    .maybeSingle()
  const canEdit = isAdmin || ['engenheiro', 'arquiteto'].includes(member?.role_code ?? '')

  return <ObraDetail obra={obra} isAdmin={isAdmin} canEdit={canEdit} />
}
