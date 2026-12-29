'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { MapPin } from 'lucide-react'
import type { Jogo, JogoId } from '@/lib/jogos/catalogo'
import { guardaToken } from '../sala/sala-comum'

export default function CriarSala({ jogos }: { jogos: Jogo[] }) {
  const router = useRouter()
  const [jogo, setJogo] = useState<JogoId>(jogos[0].id)
  const [apelido, setApelido] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function criar(e: React.FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setErro('')
    try {
      const r = await fetch('/api/jogos/salas', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jogo, apelido }),
      })
      const d = await r.json().catch(() => null)
      if (!r.ok || !d?.token) {
        setErro(d?.erro ?? 'Não deu para criar a sala. Tente de novo.')
        setEnviando(false)
        return
      }
      guardaToken(d.sala.codigo, d.token)
      router.push('/sala/' + d.sala.codigo)
    } catch {
      setErro('Sem conexão. Tente de novo.')
      setEnviando(false)
    }
  }

  return (
    <form onSubmit={criar} className="space-y-5 rounded-2xl bg-white p-5 shadow-lg">
      <fieldset className="space-y-2">
        <legend className="mb-2 font-bold text-slate-800">Escolha o jogo</legend>
        {jogos.map((j) => (
          <label
            key={j.id}
            className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3 ${
              jogo === j.id ? 'border-sky-600 bg-sky-50' : 'border-slate-200'
            }`}
          >
            <input
              type="radio"
              name="jogo"
              value={j.id}
              checked={jogo === j.id}
              onChange={() => setJogo(j.id)}
              className="mt-1 h-4 w-4 shrink-0 accent-sky-600"
            />
            <MapPin size={20} className="mt-0.5 shrink-0 text-sky-700" />
            <span className="min-w-0">
              <span className="block font-semibold text-slate-900">{j.nome}</span>
              <span className="block text-sm leading-snug text-slate-500">{j.descricao}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <label className="block">
        <span className="text-sm font-semibold text-slate-700">Seu apelido no jogo</span>
        <input
          value={apelido}
          onChange={(e) => setApelido(e.target.value)}
          maxLength={14}
          required
          autoComplete="off"
          className="mt-1 w-full rounded-xl border-2 border-slate-200 px-4 py-3 text-lg focus:border-sky-500 focus:outline-none"
        />
      </label>

      <p className="text-xs leading-snug text-slate-500">
        De 2 a 6 jogadores. Quem entra pelo código não faz cadastro: só digita o código e um
        apelido. Sem conversa, sem foto e sem idade. As perguntas são do nível médio (10 anos).
      </p>

      {erro && <p className="text-sm font-medium text-red-600">{erro}</p>}
      <button
        type="submit"
        disabled={enviando}
        className="w-full rounded-xl bg-sky-600 py-3 text-lg font-bold text-white hover:bg-sky-700 disabled:opacity-60"
      >
        {enviando ? 'Criando…' : 'Criar sala'}
      </button>
    </form>
  )
}
