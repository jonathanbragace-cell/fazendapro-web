'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Camera, CheckCircle2, RefreshCw, Home } from 'lucide-react'
import { parseNum, hojeISO } from '@/lib/casas'
import type { CasaOpcao, EtapaOpcao } from './page'

export default function LancarManager({
  casas,
  etapas,
  erroInicial,
}: {
  casas: CasaOpcao[]
  etapas: EtapaOpcao[]
  erroInicial: string | null
}) {
  const supabase = createClient()
  const inputRef = useRef<HTMLInputElement>(null)

  const [casaId, setCasaId] = useState(casas[0]?.id ?? '')
  const [etapaNumero, setEtapaNumero] = useState<number>(etapas[0]?.numero ?? 1)
  const [valor, setValor] = useState('')
  const [descricao, setDescricao] = useState('')

  const [foto, setFoto] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')
  const [sucesso, setSucesso] = useState(false)

  function escolherFoto(f: File | null) {
    setSucesso(false)
    setErro('')
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setFoto(f)
    setPreviewUrl(f ? URL.createObjectURL(f) : null)
  }

  function limparParaProxima() {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setFoto(null)
    setPreviewUrl(null)
    setValor('')
    setDescricao('')
    // Mantém casa e etapa selecionadas para o próximo lançamento.
  }

  async function salvar() {
    if (!casaId) {
      setErro('Selecione a casa.')
      return
    }
    if (!foto) {
      setErro('A foto do comprovante é obrigatória.')
      return
    }
    if (parseNum(valor) <= 0) {
      setErro('Informe um valor maior que zero.')
      return
    }
    setSaving(true)
    setErro('')

    // 1. Sobe a foto do comprovante no bucket privado "casas".
    const ext = foto.name.includes('.') ? foto.name.split('.').pop() : 'jpg'
    const path = `${casaId}/${crypto.randomUUID()}.${ext}`
    const up = await supabase.storage.from('casas').upload(path, foto, { upsert: false })
    if (up.error) {
      setSaving(false)
      setErro(`Erro ao enviar o comprovante: ${up.error.message}`)
      return
    }

    // 2. Lança a compra (tipo = material).
    const { error } = await supabase
      .schema('obras')
      .from('lancamentos')
      .insert({
        casa_id: casaId,
        data: hojeISO(),
        etapa_numero: etapaNumero,
        tipo: 'material',
        descricao: descricao.trim() || null,
        valor: parseNum(valor),
        recibo_path: up.data.path,
      })
    setSaving(false)
    if (error) {
      setErro(error.message)
      return
    }
    setSucesso(true)
    limparParaProxima()
  }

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
          <p className="text-gray-500 text-sm">Cadastre uma casa antes de lançar compras.</p>
          <Link href="/casas" className="inline-block mt-3 text-amber-600 text-sm font-medium">
            Ir para Casas
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div>
      <h1 className="text-xl font-bold text-gray-900 mb-1">Lançar compra</h1>
      <p className="text-gray-500 text-xs mb-4">Fotografe o comprovante e preencha os dados.</p>

      {sucesso && (
        <div className="mb-4 rounded-lg bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-800 flex items-center gap-2">
          <CheckCircle2 size={18} /> Compra lançada. Pronta para a próxima.
        </div>
      )}

      {/* Passo 1 — comprovante (câmera traseira) */}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => escolherFoto(e.target.files?.[0] ?? null)}
      />

      {!previewUrl ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50 text-amber-700 py-10 active:scale-[0.99] transition-transform"
        >
          <Camera size={36} />
          <span className="font-semibold">Tirar foto do comprovante</span>
          <span className="text-xs text-amber-600">Obrigatório para salvar</span>
        </button>
      ) : (
        <div className="rounded-2xl overflow-hidden border border-gray-200 bg-black">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt="Comprovante" className="w-full max-h-72 object-contain" />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="w-full flex items-center justify-center gap-2 bg-white text-amber-700 py-3 text-sm font-medium border-t border-gray-100"
          >
            <RefreshCw size={16} /> Tirar outra foto
          </button>
        </div>
      )}

      {/* Passo 2 — dados */}
      <div className="mt-5 space-y-4">
        <div>
          <label className="text-sm font-medium text-gray-700 block mb-1">Casa *</label>
          <select
            value={casaId}
            onChange={(e) => setCasaId(e.target.value)}
            className="w-full px-3 py-3 rounded-lg border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            {casas.map((c) => (
              <option key={c.id} value={c.id}>{c.nome}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-sm font-medium text-gray-700 block mb-1">Etapa *</label>
          <select
            value={etapaNumero}
            onChange={(e) => setEtapaNumero(Number(e.target.value))}
            className="w-full px-3 py-3 rounded-lg border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            {etapas.map((e) => (
              <option key={e.numero} value={e.numero}>{e.numero}. {e.nome}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-sm font-medium text-gray-700 block mb-1">Tipo</label>
          <div className="px-3 py-3 rounded-lg bg-gray-50 border border-gray-200 text-sm text-gray-700">
            Material
          </div>
        </div>

        <div>
          <label className="text-sm font-medium text-gray-700 block mb-1">Valor (R$) *</label>
          <Input inputMode="decimal" placeholder="Ex.: 350,00" value={valor}
            onChange={(e) => setValor(e.target.value)} />
        </div>

        <div>
          <label className="text-sm font-medium text-gray-700 block mb-1">Descrição</label>
          <Input placeholder="Ex.: Cimento, 10 sacos" value={descricao}
            onChange={(e) => setDescricao(e.target.value)} />
        </div>

        {erro && <p className="text-red-500 text-sm">{erro}</p>}

        <Button
          className="w-full h-12 bg-amber-600 hover:bg-amber-700 text-white text-base disabled:opacity-50"
          onClick={salvar}
          disabled={saving || !foto}
        >
          {saving ? 'Salvando...' : 'Salvar compra'}
        </Button>
        {!foto && (
          <p className="text-center text-xs text-gray-400">
            Tire a foto do comprovante para liberar o Salvar.
          </p>
        )}
      </div>
    </div>
  )
}
