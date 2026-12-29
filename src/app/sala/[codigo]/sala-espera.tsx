'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Moldura } from '../entrada'
import { BotoesLingua, FormEntrar } from '../entrar-sala'
import { apagaToken, msgErro, NOMES_JOGO, TXT, useLingua, useToken } from '../sala-comum'

interface Vista {
  codigo: string
  jogo: string
  status: 'espera' | 'jogando'
  jogadores: string[]
  eu: number
  anfitriao: boolean
  versao: number
}

export default function SalaEspera({ codigo }: { codigo: string }) {
  const router = useRouter()
  const [lingua, setLingua] = useLingua()
  const t = TXT[lingua]
  const token = useToken(codigo) // null = ainda lendo o aparelho; '' = não entrou
  const [sala, setSala] = useState<Vista | null>(null)
  const [naoAchou, setNaoAchou] = useState(false)
  const [off, setOff] = useState(false)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const viuEspera = useRef(false)
  const versao = useRef(-1)

  const vaiPartida = useCallback(
    (jogo: string) => window.location.assign(`/partida/${jogo}.html?sala=${encodeURIComponent(codigo)}`),
    [codigo],
  )

  const recebe = useCallback(
    (s: Vista) => {
      versao.current = s.versao
      setSala(s)
      if (s.status === 'espera') viuEspera.current = true
      // Quem estava esperando vai direto para a partida quando ela começa.
      else if (viuEspera.current) vaiPartida(s.jogo)
    },
    [vaiPartida],
  )

  const puxa = useCallback(async () => {
    if (!token) return
    try {
      const r = await fetch(`/api/sala/${encodeURIComponent(codigo)}?v=${versao.current}`, {
        cache: 'no-store',
        headers: { 'x-sala-token': token },
      })
      setOff(false)
      if (r.status === 404) return setNaoAchou(true)
      if (r.status === 401) {
        // tirado da sala, ou o token deste aparelho não vale mais
        return apagaToken(codigo)
      }
      const d = await r.json()
      if (d.sala) recebe(d.sala)
    } catch {
      setOff(true)
    }
  }, [codigo, token, recebe])

  useEffect(() => {
    if (!token) return
    const ja = setTimeout(puxa, 0)
    const id = setInterval(() => !document.hidden && puxa(), 2000)
    const volta = () => !document.hidden && puxa()
    document.addEventListener('visibilitychange', volta)
    return () => {
      clearTimeout(ja)
      clearInterval(id)
      document.removeEventListener('visibilitychange', volta)
    }
  }, [token, puxa])

  async function pede(corpo: object) {
    if (!token) return
    setEnviando(true)
    setErro('')
    try {
      const r = await fetch(`/api/sala/${encodeURIComponent(codigo)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-sala-token': token },
        body: JSON.stringify(corpo),
      })
      const d = await r.json().catch(() => null)
      if (!r.ok) setErro(msgErro(lingua, d))
      if (d?.sala) recebe(d.sala)
    } catch {
      setErro(t.semRede)
    }
    setEnviando(false)
  }

  async function sair() {
    await pede({ t: 'sair' })
    apagaToken(codigo)
    router.push('/sala')
  }

  if (token === null) return <Moldura><p className="text-slate-600">{t.carregando}</p></Moldura>

  if (naoAchou)
    return (
      <Moldura>
        <p className="font-semibold text-slate-800">{t.naoAchou}</p>
        <button onClick={() => router.push('/sala')} className="w-full rounded-xl border-2 border-slate-200 py-3 font-semibold text-slate-700">
          {t.entrar}
        </button>
      </Moldura>
    )

  // Sem token neste aparelho: entra com o código já preenchido.
  if (!token)
    return (
      <Moldura>
        <h1 className="text-2xl font-extrabold text-slate-900">
          {t.sala} <span className="tracking-[0.2em] text-sky-700">{codigo}</span>
        </h1>
        <BotoesLingua lingua={lingua} muda={setLingua} />
        <FormEntrar lingua={lingua} codigoFixo={codigo} aoEntrar={() => {}} />
      </Moldura>
    )

  if (!sala) return <Moldura><p className="text-slate-600">{off ? t.semRede : t.carregando}</p></Moldura>

  const n = sala.jogadores.length
  return (
    <Moldura>
      <div>
        <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">{NOMES_JOGO[sala.jogo]?.[lingua]}</p>
        <h1 className="text-2xl font-extrabold text-slate-900">{t.sala}</h1>
        {sala.status === 'espera' && sala.anfitriao && <p className="mt-1 text-sm text-slate-600">{t.passeCodigo}</p>}
        <p className="mt-2 rounded-xl bg-sky-50 py-3 text-center text-3xl font-extrabold tracking-[0.25em] text-sky-800 sm:text-4xl">
          {sala.codigo}
        </p>
      </div>

      <BotoesLingua lingua={lingua} muda={setLingua} />

      <div>
        <h2 className="mb-2 font-bold text-slate-800">
          {t.jogadores} ({n}/6)
        </h2>
        <ol className="space-y-2">
          {sala.jogadores.map((apelido, i) => (
            <li key={i} className="flex items-center gap-3 rounded-xl border-2 border-slate-100 px-3 py-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-600 text-sm font-bold text-white">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold text-slate-800">
                {apelido}
                {i + 1 === sala.eu && <span className="font-normal text-slate-500"> ({t.voce})</span>}
                {i === 0 && <span className="font-normal text-slate-500"> · {t.anfitriao}</span>}
              </span>
              {sala.anfitriao && sala.status === 'espera' && i > 0 && (
                <button
                  onClick={() => pede({ t: 'remover', i: i + 1 })}
                  disabled={enviando}
                  className="shrink-0 rounded-lg px-2 py-1 text-sm text-red-600 hover:bg-red-50"
                >
                  {t.tirar}
                </button>
              )}
            </li>
          ))}
        </ol>
      </div>

      {off && <p className="text-sm text-amber-700">{t.semRede}</p>}
      {erro && <p className="text-sm font-medium text-red-600">{erro}</p>}

      {sala.status === 'jogando' ? (
        <>
          <p className="text-slate-700">{t.jogando}</p>
          <button onClick={() => vaiPartida(sala.jogo)} className="w-full rounded-xl bg-sky-600 py-3 text-lg font-bold text-white hover:bg-sky-700">
            {t.voltarPartida}
          </button>
        </>
      ) : sala.anfitriao ? (
        <>
          <button
            onClick={() => pede({ t: 'comecar' })}
            disabled={enviando || n < 2}
            className="w-full rounded-xl bg-sky-600 py-3 text-lg font-bold text-white hover:bg-sky-700 disabled:opacity-50"
          >
            {enviando ? t.comecando : t.comecar}
          </button>
          {n < 2 && <p className="text-center text-sm text-slate-500">{t.faltam}</p>}
        </>
      ) : (
        <p className="rounded-xl bg-slate-50 p-3 text-center text-slate-700">{t.esperando}</p>
      )}

      {!sala.anfitriao && sala.status === 'espera' && (
        <button onClick={sair} className="w-full rounded-xl border-2 border-slate-200 py-2 font-semibold text-slate-600">
          {t.sair}
        </button>
      )}
    </Moldura>
  )
}
