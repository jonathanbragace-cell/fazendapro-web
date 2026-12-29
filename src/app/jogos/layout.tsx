import { redirect } from 'next/navigation'
import { getUserModulos } from '@/lib/modulos-server'

export const dynamic = 'force-dynamic'

export default async function JogosLayout({ children }: { children: React.ReactNode }) {
  const mods = await getUserModulos()
  if (!mods.includes('jogos')) redirect('/modulos')
  return <div className="min-h-screen bg-gradient-to-b from-sky-700 to-sky-900 font-sans">{children}</div>
}
