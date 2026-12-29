'use client'

import { BotoesLingua, FormEntrar } from './entrar-sala'
import { TXT, useLingua } from './sala-comum'

export default function Entrada({ codigoInicial }: { codigoInicial: string }) {
  const [lingua, setLingua] = useLingua()
  const t = TXT[lingua]
  return (
    <Moldura>
      <h1 className="text-2xl font-extrabold text-slate-900">{t.entrar}</h1>
      <BotoesLingua lingua={lingua} muda={setLingua} />
      <FormEntrar
        lingua={lingua}
        codigoInicial={codigoInicial.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)}
      />
    </Moldura>
  )
}

/** Fundo azul do jogo e um cartão branco, que cabe em telas de 320px. */
export function Moldura({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-700 to-sky-900 px-4 py-8 font-sans">
      <div className="mx-auto w-full max-w-md space-y-5 rounded-2xl bg-white p-5 shadow-lg sm:p-8">
        {children}
      </div>
    </div>
  )
}
