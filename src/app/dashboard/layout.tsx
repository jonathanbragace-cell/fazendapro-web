import { redirect } from 'next/navigation'
import { Sidebar } from '@/components/sidebar'
import { getUserModulos } from '@/lib/modulos-server'

export const dynamic = 'force-dynamic'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const mods = await getUserModulos()
  // Só entra no módulo Fazenda quem tem o módulo liberado.
  if (!mods.includes('fazenda')) redirect('/modulos')

  return (
    <div className="flex h-screen bg-gray-50">
      <Sidebar />
      <main className="flex-1 overflow-y-auto pt-14 md:pt-0 pb-16 md:pb-0">
        {children}
      </main>
    </div>
  )
}
