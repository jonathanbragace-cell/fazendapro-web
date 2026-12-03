'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Home, Grid3x3, LogOut } from 'lucide-react'

export default function CasasChrome({ multiModulo }: { multiModulo: boolean }) {
  const router = useRouter()
  const supabase = createClient()

  async function sair() {
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  return (
    <header className="sticky top-0 z-20 bg-amber-600 text-white shadow-sm">
      <div className="max-w-2xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
        <Link href="/casas" className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
            <Home size={18} />
          </div>
          <div className="min-w-0 leading-tight">
            <p className="font-bold text-sm truncate">Casas</p>
            <p className="text-[10px] text-amber-100 truncate">Sombra &amp; Braga</p>
          </div>
        </Link>
        <div className="flex items-center gap-1 shrink-0">
          {multiModulo && (
            <Link
              href="/modulos"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm hover:bg-white/15 transition-colors"
            >
              <Grid3x3 size={16} />
              <span className="hidden sm:inline">Módulos</span>
            </Link>
          )}
          <button
            onClick={sair}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm hover:bg-white/15 transition-colors"
          >
            <LogOut size={16} />
            <span className="hidden sm:inline">Sair</span>
          </button>
        </div>
      </div>
    </header>
  )
}
