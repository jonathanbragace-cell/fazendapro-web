import Link from 'next/link'
import { Grid3x3 } from 'lucide-react'
import { getUserModulos } from '@/lib/modulos-server'
import { JOGOS, JOGO_ORDER } from '@/lib/jogos/catalogo'
import CriarSala from './criar-sala'

export const dynamic = 'force-dynamic'

export default async function JogosPage() {
  const mods = await getUserModulos()
  const jogos = JOGO_ORDER.map((id) => JOGOS[id])

  return (
    <div className="mx-auto w-full max-w-md px-4 py-6">
      <div className="mb-5 flex items-center justify-between gap-3 text-white">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold leading-tight">Jogos Educativos</h1>
          <p className="text-sm text-sky-100">Cada um joga no seu aparelho, com o código da sala.</p>
        </div>
        {mods.length > 1 && (
          <Link
            href="/modulos"
            className="flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm hover:bg-white/15"
          >
            <Grid3x3 size={16} />
            <span>Módulos</span>
          </Link>
        )}
      </div>

      <CriarSala jogos={jogos} />

      <Link
        href="/sala"
        className="mt-4 block rounded-2xl border-2 border-white/30 py-3 text-center font-semibold text-white hover:bg-white/10"
      >
        Entrar numa sala com código
      </Link>
    </div>
  )
}
