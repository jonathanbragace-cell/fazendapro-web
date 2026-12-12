import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getUserModulos } from '@/lib/modulos-server'
import { MODULOS, MODULO_ORDER, MODULO_HREF } from '@/lib/modulos'

export const dynamic = 'force-dynamic'

export default async function ModulosPage() {
  const mods = await getUserModulos()

  // Usuário de um único módulo entra direto nele.
  // Quem só tem Casas cai direto no Diário da obra.
  if (mods.length === 1) {
    redirect(mods[0] === 'casas' ? '/casas/diario' : MODULO_HREF[mods[0]])
  }

  const disponiveis = MODULO_ORDER.filter((id) => mods.includes(id))

  return (
    <div className="min-h-screen bg-gradient-to-b from-green-950 to-green-900 flex flex-col">
      <div className="flex-1 flex flex-col items-center justify-center px-5 py-10">
        <div className="w-full max-w-md">
          {/* Marca */}
          <div className="text-center mb-8">
            <div className="flex justify-center mb-4">
              <img
                src="/logo/simbolo-branco.svg"
                alt="Logomarca Sombra & Braga"
                className="w-20 h-20 object-contain"
              />
            </div>
            <h1 className="text-xl font-bold text-white leading-tight">Sombra &amp; Braga</h1>
            <p className="text-green-300 text-sm">Empreendimentos</p>
          </div>

          {disponiveis.length === 0 ? (
            <div className="bg-white/10 border border-white/15 rounded-2xl p-6 text-center">
              <p className="text-white font-medium">Nenhum módulo liberado</p>
              <p className="text-green-200 text-sm mt-1">
                Fale com o administrador para liberar seu acesso.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-green-200 text-[11px] font-semibold uppercase tracking-wide text-center mb-1">
                Selecione um módulo
              </p>
              {disponiveis.map((id) => {
                const m = MODULOS[id]
                const Icon = m.icon
                return (
                  <Link
                    key={id}
                    href={m.href}
                    className={`flex items-center gap-4 bg-white rounded-2xl p-4 border-2 border-transparent ${m.corHover} transition-colors shadow-sm active:scale-[0.99]`}
                  >
                    <div
                      className={`${m.cor} w-12 h-12 rounded-xl flex items-center justify-center shrink-0`}
                    >
                      <Icon size={24} className="text-white" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-gray-900">{m.nome}</p>
                      <p className="text-gray-500 text-[13px] leading-snug">{m.descricao}</p>
                    </div>
                  </Link>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
