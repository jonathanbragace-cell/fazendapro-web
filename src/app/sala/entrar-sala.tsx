'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { guardaToken, msgErro, TXT, type Lingua } from './sala-comum'

/** Formulário de entrada: só código e apelido. */
export function FormEntrar({
  lingua,
  codigoFixo,
  codigoInicial = '',
  aoEntrar,
}: {
  lingua: Lingua
  codigoFixo?: string
  codigoInicial?: string
  aoEntrar?: () => void
}) {
  const t = TXT[lingua]
  const router = useRouter()
  const [codigo, setCodigo] = useState(codigoFixo ?? codigoInicial)
  const [apelido, setApelido] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function entrar(e: React.FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setErro('')
    try {
      const r = await fetch('/api/sala/entrar', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigo, apelido }),
      })
      const d = await r.json().catch(() => null)
      if (!r.ok || !d?.token) {
        setErro(msgErro(lingua, d))
        setEnviando(false)
        return
      }
      guardaToken(d.sala.codigo, d.token)
      if (aoEntrar) aoEntrar()
      else router.push('/sala/' + d.sala.codigo)
    } catch {
      setErro(t.semRede)
      setEnviando(false)
    }
  }

  return (
    <form onSubmit={entrar} className="space-y-4">
      {!codigoFixo && (
        <label className="block">
          <span className="text-sm font-semibold text-slate-700">{t.codigo}</span>
          <input
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            required
            minLength={6}
            maxLength={6}
            className="mt-1 w-full rounded-xl border-2 border-slate-200 px-4 py-3 text-center text-2xl font-bold tracking-[0.3em] uppercase focus:border-sky-500 focus:outline-none"
            placeholder="ABC234"
          />
        </label>
      )}
      <label className="block">
        <span className="text-sm font-semibold text-slate-700">{t.apelido}</span>
        <input
          value={apelido}
          onChange={(e) => setApelido(e.target.value)}
          maxLength={14}
          autoComplete="off"
          required
          className="mt-1 w-full rounded-xl border-2 border-slate-200 px-4 py-3 text-lg focus:border-sky-500 focus:outline-none"
        />
        <span className="mt-1 block text-xs text-slate-500">{t.dicaApelido}</span>
      </label>
      {erro && <p className="text-sm font-medium text-red-600">{erro}</p>}
      <button
        type="submit"
        disabled={enviando}
        className="w-full rounded-xl bg-sky-600 py-3 text-lg font-bold text-white hover:bg-sky-700 disabled:opacity-60"
      >
        {enviando ? t.entrando : t.entrarBotao}
      </button>
    </form>
  )
}

export function BotoesLingua({ lingua, muda }: { lingua: Lingua; muda: (l: Lingua) => void }) {
  return (
    <div className="flex gap-2" role="group" aria-label={TXT[lingua].idioma}>
      {(['pt', 'en'] as const).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={lingua === l}
          onClick={() => muda(l)}
          className={`flex-1 rounded-xl border-2 py-2 font-semibold ${
            lingua === l ? 'border-sky-600 bg-sky-50 text-sky-800' : 'border-slate-200 text-slate-600'
          }`}
        >
          {l === 'pt' ? 'Português' : 'English'}
        </button>
      ))}
    </div>
  )
}
