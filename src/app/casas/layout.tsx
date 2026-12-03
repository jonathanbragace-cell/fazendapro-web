import { redirect } from 'next/navigation'
import { getUserModulos } from '@/lib/modulos-server'
import CasasChrome from './casas-chrome'

export const dynamic = 'force-dynamic'

export default async function CasasLayout({ children }: { children: React.ReactNode }) {
  const mods = await getUserModulos()
  if (!mods.includes('casas')) redirect('/modulos')

  return (
    <div className="min-h-screen bg-gray-50">
      <CasasChrome multiModulo={mods.length > 1} />
      <main className="max-w-2xl mx-auto px-4 pb-24 pt-4">{children}</main>
    </div>
  )
}
