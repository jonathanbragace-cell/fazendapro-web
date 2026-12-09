'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Camera, Trash2, Loader2, ImagePlus, UserPlus, TrendingUp, Save, Home,
} from 'lucide-react'
import { brl, perc, dias, PERIODO, PERIODO_FATOR } from '@/lib/casas'
import type { CasaOpcao, TrabalhadorOpcao, EtapaOpcao } from './page'

type FotoRow = {
  id: string
  etapa_numero: number | null
  foto_path: string
  legenda: string | null
  url?: string | null
}
type TrabRow = {
  id: string
  trabalhador_id: string
  etapa_numero: number
  periodo: string
  valor: number
  trabalhador: { nome: string } | null
}
type Avanco = { etapa_numero: number; etapa_nome: string; etapa_peso: number; percentual: number }

export default function DiarioManager({
  casas,
  trabalhadores,
  etapas,
  erroInicial,
}: {
  casas: CasaOpcao[]
  trabalhadores: TrabalhadorOpcao[]
  etapas: EtapaOpcao[]
  erroInicial: string | null
}) {
  const supabase = createClient()

  const hoje = (() => {
    const d = new Date()
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    return local.toISOString().slice(0, 10)
  })()

  const [casaId, setCasaId] = useState(casas[0]?.id ?? '')
  const [data, setData] = useState(hoje)

  const [diarioId, setDiarioId] = useState<string | null>(null)
  const [responsavel, setResponsavel] = useState('')
  const [observacao, setObservacao] = useState('')
  const [salvandoCabecalho, setSalvandoCabecalho] = useState(false)

  const [fotos, setFotos] = useState<FotoRow[]>([])
  const [trabs, setTrabs] = useState<TrabRow[]>([])
  const [avanco, setAvanco] = useState<Avanco[]>([])

  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')

  const nomeEtapa = useCallback(
    (n: number | null) => (n == null ? null : etapas.find((e) => e.numero === n)?.nome ?? `Etapa ${n}`),
    [etapas],
  )

  // ---- Carregar o dia ---------------------------------------------------
  const carregar = useCallback(async () => {
    if (!casaId) return
    setCarregando(true)
    setErro('')

    // Avanço das etapas (existe mesmo sem diário)
    const av = await supabase
      .schema('obras')
      .from('v_casa_etapa_totais')
      .select('etapa_numero, etapa_nome, etapa_peso, percentual')
      .eq('casa_id', casaId)
      .order('etapa_numero')
    if (av.error) setErro(av.error.message)
    setAvanco((av.data ?? []) as Avanco[])

    // Diário do dia (um por casa por dia)
    const d = await supabase
      .schema('obras')
      .from('diario')
      .select('id, responsavel, observacao')
      .eq('casa_id', casaId)
      .eq('data', data)
      .maybeSingle()

    if (d.data) {
      setDiarioId(d.data.id)
      setResponsavel(d.data.responsavel ?? '')
      setObservacao(d.data.observacao ?? '')
      await Promise.all([carregarFotos(d.data.id), carregarTrabs(d.data.id)])
    } else {
      setDiarioId(null)
      setResponsavel('')
      setObservacao('')
      setFotos([])
      setTrabs([])
    }
    setCarregando(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [casaId, data])

  useEffect(() => {
    carregar()
  }, [carregar])

  async function carregarFotos(id: string) {
    const { data: rows } = await supabase
      .schema('obras')
      .from('diario_fotos')
      .select('id, etapa_numero, foto_path, legenda')
      .eq('diario_id', id)
      .order('created_at')
    const lista = (rows ?? []) as FotoRow[]
    if (lista.length) {
      const { data: signed } = await supabase.storage
        .from('casas')
        .createSignedUrls(lista.map((f) => f.foto_path), 3600)
      const mapa = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]))
      lista.forEach((f) => (f.url = mapa.get(f.foto_path) ?? null))
    }
    setFotos(lista)
  }

  async function carregarTrabs(id: string) {
    const { data: rows } = await supabase
      .schema('obras')
      .from('diario_trabalhadores')
      .select('id, trabalhador_id, etapa_numero, periodo, valor, trabalhador:trabalhador_id(nome)')
      .eq('diario_id', id)
      .order('created_at')
    setTrabs((rows ?? []) as unknown as TrabRow[])
  }

  // Cria o diário na primeira ação do dia, se ainda não existir.
  async function garantirDiario(): Promise<string | null> {
    if (diarioId) return diarioId
    const { data: novo, error } = await supabase
      .schema('obras')
      .from('diario')
      .insert({ casa_id: casaId, data, responsavel: responsavel.trim() || null, observacao: observacao.trim() || null })
      .select('id')
      .single()
    if (error || !novo) {
      setErro(error?.message ?? 'Não foi possível abrir o diário do dia.')
      return null
    }
    setDiarioId(novo.id)
    return novo.id
  }

  async function salvarCabecalho() {
    const id = await garantirDiario()
    if (!id) return
    setSalvandoCabecalho(true)
    setErro('')
    const { error } = await supabase
      .schema('obras')
      .from('diario')
      .update({ responsavel: responsavel.trim() || null, observacao: observacao.trim() || null })
      .eq('id', id)
    setSalvandoCabecalho(false)
    if (error) setErro(error.message)
  }

  // ---- Bloco A: fotos ---------------------------------------------------
  const fotoInputRef = useRef<HTMLInputElement>(null)
  const [fotoFile, setFotoFile] = useState<File | null>(null)
  const [fotoPreview, setFotoPreview] = useState<string | null>(null)
  const [fotoEtapa, setFotoEtapa] = useState<string>('')
  const [fotoLegenda, setFotoLegenda] = useState('')
  const [enviandoFoto, setEnviandoFoto] = useState(false)

  function escolherFoto(f: File | null) {
    if (fotoPreview) URL.revokeObjectURL(fotoPreview)
    setFotoFile(f)
    setFotoPreview(f ? URL.createObjectURL(f) : null)
  }

  async function adicionarFoto() {
    if (!fotoFile) {
      setErro('Tire a foto antes de adicionar.')
      return
    }
    setEnviandoFoto(true)
    setErro('')
    const id = await garantirDiario()
    if (!id) {
      setEnviandoFoto(false)
      return
    }
    const ext = fotoFile.name.includes('.') ? fotoFile.name.split('.').pop() : 'jpg'
    const path = `${casaId}/diario/${crypto.randomUUID()}.${ext}`
    const up = await supabase.storage.from('casas').upload(path, fotoFile, { upsert: false })
    if (up.error) {
      setEnviandoFoto(false)
      setErro(`Erro ao enviar a foto: ${up.error.message}`)
      return
    }
    const { error } = await supabase.schema('obras').from('diario_fotos').insert({
      diario_id: id,
      etapa_numero: fotoEtapa ? Number(fotoEtapa) : null,
      foto_path: up.data.path,
      legenda: fotoLegenda.trim() || null,
    })
    setEnviandoFoto(false)
    if (error) {
      setErro(error.message)
      return
    }
    escolherFoto(null)
    setFotoLegenda('')
    if (fotoInputRef.current) fotoInputRef.current.value = ''
    await carregarFotos(id)
  }

  async function removerFoto(f: FotoRow) {
    setErro('')
    const { error } = await supabase.schema('obras').from('diario_fotos').delete().eq('id', f.id)
    if (error) {
      setErro(error.message)
      return
    }
    await supabase.storage.from('casas').remove([f.foto_path])
    if (diarioId) await carregarFotos(diarioId)
  }

  // ---- Bloco B: quem trabalhou -----------------------------------------
  const [trabId, setTrabId] = useState(trabalhadores[0]?.id ?? '')
  const [trabEtapa, setTrabEtapa] = useState<number>(etapas[0]?.numero ?? 1)
  const [trabPeriodo, setTrabPeriodo] = useState<'dia_inteiro' | 'meio_dia'>('dia_inteiro')
  const [addandoTrab, setAddandoTrab] = useState(false)

  async function adicionarTrab() {
    if (!trabId) {
      setErro('Selecione o trabalhador.')
      return
    }
    setAddandoTrab(true)
    setErro('')
    const id = await garantirDiario()
    if (!id) {
      setAddandoTrab(false)
      return
    }
    // valor fica a cargo do trigger (diária do dia, metade se meio dia).
    const { error } = await supabase.schema('obras').from('diario_trabalhadores').insert({
      diario_id: id,
      trabalhador_id: trabId,
      etapa_numero: trabEtapa,
      periodo: trabPeriodo,
    })
    setAddandoTrab(false)
    if (error) {
      setErro(error.message) // mensagens do banco já vêm em português
      return
    }
    await carregarTrabs(id)
  }

  async function removerTrab(id: string) {
    setErro('')
    const { error } = await supabase.schema('obras').from('diario_trabalhadores').delete().eq('id', id)
    if (error) {
      setErro(error.message)
      return
    }
    if (diarioId) await carregarTrabs(diarioId)
  }

  // ---- Bloco C: avanço --------------------------------------------------
  const [rascunho, setRascunho] = useState<Record<number, string>>({})
  const [salvandoEtapa, setSalvandoEtapa] = useState<number | null>(null)

  function valorAvanco(n: number): string {
    if (rascunho[n] !== undefined) return rascunho[n]
    const a = avanco.find((x) => x.etapa_numero === n)
    return a ? String(a.percentual) : '0'
  }

  async function salvarAvanco(n: number) {
    const bruto = valorAvanco(n).replace(',', '.')
    let v = parseFloat(bruto)
    if (!isFinite(v)) v = 0
    if (v < 0) v = 0
    if (v > 100) v = 100
    setSalvandoEtapa(n)
    setErro('')
    const { error } = await supabase
      .schema('obras')
      .from('casa_etapas')
      .update({ percentual: v })
      .eq('casa_id', casaId)
      .eq('etapa_numero', n)
    setSalvandoEtapa(null)
    if (error) {
      setErro(error.message)
      return
    }
    setAvanco((prev) => prev.map((a) => (a.etapa_numero === n ? { ...a, percentual: v } : a)))
    setRascunho((prev) => {
      const c = { ...prev }
      delete c[n]
      return c
    })
  }

  const percObra = avanco.reduce((s, a) => s + a.etapa_peso * a.percentual, 0) / 100

  if (casas.length === 0) {
    return (
      <div>
        {erroInicial && (
          <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            {erroInicial}
          </div>
        )}
        <div className="bg-white border border-gray-200 rounded-xl p-8 text-center">
          <Home size={32} className="mx-auto text-gray-300 mb-2" />
          <p className="text-gray-500 text-sm">Cadastre uma casa para começar o diário.</p>
          <Link href="/casas" className="inline-block mt-3 text-amber-600 text-sm font-medium">Ir para Casas</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="pb-6">
      <h1 className="text-xl font-bold text-gray-900 mb-3">Diário da obra</h1>

      {/* Casa + data */}
      <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-4 space-y-3 mb-4">
        <div>
          <label className="text-sm font-medium text-gray-700 block mb-1">Casa</label>
          <select
            value={casaId}
            onChange={(e) => setCasaId(e.target.value)}
            className="w-full px-3 py-3 rounded-lg border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            {casas.map((c) => (<option key={c.id} value={c.id}>{c.nome}</option>))}
          </select>
        </div>
        <div>
          <label className="text-sm font-medium text-gray-700 block mb-1">Data</label>
          <input
            type="date"
            value={data}
            max={hoje}
            onChange={(e) => setData(e.target.value || hoje)}
            className="w-full px-3 py-3 rounded-lg border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>
        <div>
          <label className="text-sm font-medium text-gray-700 block mb-1">Responsável</label>
          <Input placeholder="Quem tocou a obra hoje" value={responsavel}
            onChange={(e) => setResponsavel(e.target.value)} onBlur={salvarCabecalho} />
        </div>
        <div>
          <label className="text-sm font-medium text-gray-700 block mb-1">Observação do dia</label>
          <textarea
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
            onBlur={salvarCabecalho}
            rows={2}
            placeholder="Opcional"
            className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none"
          />
          {salvandoCabecalho && (
            <p className="text-[11px] text-gray-400 mt-1 flex items-center gap-1">
              <Loader2 size={11} className="animate-spin" /> Salvando…
            </p>
          )}
        </div>
      </div>

      {erro && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {erro}
        </div>
      )}

      {carregando && (
        <p className="text-sm text-gray-400 flex items-center gap-1 mb-4">
          <Loader2 size={14} className="animate-spin" /> Carregando o dia…
        </p>
      )}

      {/* Bloco A — Fotos do dia */}
      <section className="mb-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-700 mb-2">
          <ImagePlus size={16} className="text-amber-600" /> Fotos do dia
        </h2>

        <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-4 space-y-3">
          <input
            ref={fotoInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => escolherFoto(e.target.files?.[0] ?? null)}
          />

          {!fotoPreview ? (
            <button
              type="button"
              onClick={() => fotoInputRef.current?.click()}
              className="w-full flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-amber-300 bg-amber-50 text-amber-700 py-8 active:scale-[0.99] transition-transform"
            >
              <Camera size={30} />
              <span className="font-semibold text-sm">Tirar foto</span>
            </button>
          ) : (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={fotoPreview} alt="Prévia" className="w-full max-h-56 object-contain rounded-lg bg-black" />
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">Etapa</label>
                <select
                  value={fotoEtapa}
                  onChange={(e) => setFotoEtapa(e.target.value)}
                  className="w-full px-3 py-3 rounded-lg border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="">Sem etapa</option>
                  {etapas.map((e) => (<option key={e.numero} value={e.numero}>{e.numero}. {e.nome}</option>))}
                </select>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">Legenda</label>
                <Input placeholder="Opcional" value={fotoLegenda} onChange={(e) => setFotoLegenda(e.target.value)} />
              </div>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => { escolherFoto(null); setFotoLegenda('') }}>
                  Descartar
                </Button>
                <Button className="flex-1 bg-amber-600 hover:bg-amber-700 text-white" onClick={adicionarFoto} disabled={enviandoFoto}>
                  {enviandoFoto ? 'Enviando…' : 'Adicionar foto'}
                </Button>
              </div>
            </>
          )}

          {fotos.length > 0 && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              {fotos.map((f) => (
                <div key={f.id} className="relative rounded-lg overflow-hidden border border-gray-200">
                  {f.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={f.url} alt={f.legenda ?? 'Foto'} className="w-full h-28 object-cover" />
                  ) : (
                    <div className="w-full h-28 bg-gray-100 flex items-center justify-center text-gray-300">
                      <ImagePlus size={20} />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => removerFoto(f)}
                    className="absolute top-1 right-1 w-7 h-7 rounded-full bg-black/55 text-white flex items-center justify-center"
                    aria-label="Remover foto"
                  >
                    <Trash2 size={14} />
                  </button>
                  {(f.etapa_numero != null || f.legenda) && (
                    <div className="px-2 py-1 text-[11px] text-gray-600 bg-white">
                      {f.etapa_numero != null && <span className="text-amber-700 font-medium">{nomeEtapa(f.etapa_numero)}</span>}
                      {f.etapa_numero != null && f.legenda && ' · '}
                      {f.legenda}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Bloco B — Quem trabalhou */}
      <section className="mb-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-700 mb-2">
          <UserPlus size={16} className="text-amber-600" /> Quem trabalhou
        </h2>

        <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-4 space-y-3">
          {trabalhadores.length === 0 ? (
            <p className="text-sm text-gray-500">
              Nenhum trabalhador ativo.{' '}
              <Link href="/casas/trabalhadores" className="text-amber-600 font-medium">Cadastrar</Link>
            </p>
          ) : (
            <>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">Trabalhador</label>
                <select
                  value={trabId}
                  onChange={(e) => setTrabId(e.target.value)}
                  className="w-full px-3 py-3 rounded-lg border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  {trabalhadores.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nome}{t.funcao ? ` — ${t.funcao}` : ''} ({brl(t.valor_diaria)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">Etapa</label>
                <select
                  value={trabEtapa}
                  onChange={(e) => setTrabEtapa(Number(e.target.value))}
                  className="w-full px-3 py-3 rounded-lg border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  {etapas.map((e) => (<option key={e.numero} value={e.numero}>{e.numero}. {e.nome}</option>))}
                </select>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1.5">Período</label>
                <div className="flex gap-2">
                  {(['dia_inteiro', 'meio_dia'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setTrabPeriodo(p)}
                      className={`flex-1 px-2 py-3 rounded-lg border text-sm transition-colors ${
                        trabPeriodo === p ? 'bg-amber-50 border-amber-500 text-amber-800 font-medium' : 'border-gray-200 text-gray-600 hover:border-amber-200'
                      }`}
                    >
                      {PERIODO[p]}
                    </button>
                  ))}
                </div>
                {(() => {
                  const t = trabalhadores.find((x) => x.id === trabId)
                  if (!t) return null
                  return (
                    <p className="text-[11px] text-gray-400 mt-1">
                      Vai lançar {brl(t.valor_diaria * PERIODO_FATOR[trabPeriodo])} ({dias(PERIODO_FATOR[trabPeriodo])}).
                    </p>
                  )
                })()}
              </div>
              <Button className="w-full bg-amber-600 hover:bg-amber-700 text-white" onClick={adicionarTrab} disabled={addandoTrab}>
                {addandoTrab ? 'Adicionando…' : 'Adicionar'}
              </Button>
            </>
          )}

          {trabs.length > 0 && (
            <div className="divide-y divide-gray-100 pt-1">
              {trabs.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="text-sm text-gray-900 truncate">{t.trabalhador?.nome ?? 'Trabalhador'}</p>
                    <p className="text-[11px] text-gray-500">
                      {nomeEtapa(t.etapa_numero)} · {PERIODO[t.periodo]} · {brl(t.valor)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removerTrab(t.id)}
                    className="shrink-0 w-8 h-8 rounded-lg text-gray-400 hover:text-red-600 flex items-center justify-center"
                    aria-label="Remover"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Bloco C — Avanço */}
      <section>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-700 mb-2">
          <TrendingUp size={16} className="text-amber-600" /> Avanço das etapas
        </h2>

        <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-4">
          <div className="flex items-center justify-between gap-2 mb-3 pb-3 border-b border-gray-100">
            <span className="text-sm font-medium text-gray-600">% da obra</span>
            <span className="text-lg font-bold text-amber-700">{perc(percObra)}</span>
          </div>

          <div className="space-y-3">
            {avanco.map((a) => {
              const mudou = rascunho[a.etapa_numero] !== undefined
              return (
                <div key={a.etapa_numero}>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-sm text-gray-700 min-w-0 truncate">
                      <span className="text-gray-400">{a.etapa_numero}.</span> {a.etapa_nome}
                    </span>
                    <span className="text-[11px] text-gray-400 shrink-0">peso {a.etapa_peso}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      inputMode="numeric"
                      value={valorAvanco(a.etapa_numero)}
                      onChange={(e) =>
                        setRascunho((prev) => ({ ...prev, [a.etapa_numero]: e.target.value }))
                      }
                      className="w-20 px-3 py-2 rounded-lg border border-gray-200 text-sm text-center focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <span className="text-sm text-gray-400">%</span>
                    <div className="flex-1 h-2 rounded-full bg-gray-100 overflow-hidden">
                      <div
                        className="h-full bg-amber-500"
                        style={{ width: `${Math.min(100, Math.max(0, Number(valorAvanco(a.etapa_numero)) || 0))}%` }}
                      />
                    </div>
                    <Button
                      size="sm"
                      variant={mudou ? 'default' : 'outline'}
                      className={mudou ? 'bg-amber-600 hover:bg-amber-700 text-white px-3' : 'px-3'}
                      disabled={!mudou || salvandoEtapa === a.etapa_numero}
                      onClick={() => salvarAvanco(a.etapa_numero)}
                    >
                      {salvandoEtapa === a.etapa_numero ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>
    </div>
  )
}
