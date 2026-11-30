import { redirect } from 'next/navigation'
import { getUserModulos } from '@/lib/modulos-server'

export const dynamic = 'force-dynamic'

export default async function ObrasLayout({ children }: { children: React.ReactNode }) {
  const mods = await getUserModulos()
  // Só entra no módulo Obras quem tem o módulo liberado.
  if (!mods.includes('obras')) redirect('/modulos')
  return <>{children}</>
}
