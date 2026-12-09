'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Plus, Home, ChevronRight, ShoppingCart } from 'lucide-react'
import { brl, parseNum, SITUACAO, SITUACAO_COR } from '@/lib/casas'
import type { CasaResumo } from './page'

export default function CasasManager({
  casasIniciais,
  erroInicial,
}: {
  casasIniciais: CasaResumo[]
  erroInicial: string | null
}) {
  const router = useRouter()
  const supabase = createClient()

  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')
  const [form, setForm] = useState({
    nome: '',
    endereco: '',
    area_construida: '',
    custo_terreno: '',
    aluguel_esperado: '',
  })

  function abrir() {
    setForm({ nome: '', endereco: '', area_construida: '', custo_terreno: '', aluguel_esperado: '' })
    setErro('')
    setOpen(true)
  }

  async function salvar() {
    if (!form.nome.trim()) {
      setErro('Informe o nome da casa.')
      return
    }
    setSaving(true)
    setErro('')
    const { error } = await supabase
      .schema('obras')
      .from('casas')
      .insert({
        nome: form.nome.trim(),
        endereco: form.endereco.trim() || null,
        area_construida: parseNum(form.area_construida) || null,
        custo_terreno: parseNum(form.custo_terreno),
        aluguel_esperado: parseNum(form.aluguel_esperado),
      })
    setSaving(false)
    if (error) {
      setErro(error.message)
      return
    }
    setOpen(false)
    router.refresh()
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Minhas casas</h1>
          <p className="text-gray-500 text-xs mt-0.5">{casasIniciais.length} casa(s)</p>
        </div>
        <Button onClick={abrir} className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5">
          <Plus size={16} /> Nova casa
        </Button>
      </div>

      {/* Atalho — lançar compra */}
      <Link
        href="/casas/lancar"
        className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-xl p-4 mb-4 active:scale-[0.99] transition-transform"
      >
        <div className="w-10 h-10 rounded-lg bg-amber-600 text-white flex items-center justify-center shrink-0">
          <ShoppingCart size={20} />
        </div>
        <div className="min-w-0">
          <p className="font-semibold text-amber-800 leading-tight">Lançar compra</p>
          <p className="text-amber-700/80 text-xs">Fotografe o comprovante e registre o material</p>
        </div>
        <ChevronRight size={18} className="ml-auto text-amber-600 shrink-0" />
      </Link>

      {erroInicial && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {erroInicial}
        </div>
      )}

      {casasIniciais.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl p-8 text-center">
          <Home size={32} className="mx-auto text-gray-300 mb-2" />
          <p className="text-gray-500 text-sm">Nenhuma casa cadastrada ainda.</p>
          <p className="text-gray-400 text-xs mt-1">Toque em &quot;Nova casa&quot; para começar.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {casasIniciais.map((c) => (
            <Link
              key={c.id}
              href={`/casas/${c.id}`}
              className="block bg-white border border-gray-200 rounded-xl p-4 shadow-sm active:scale-[0.99] transition-transform"
            >
              <div className="flex items-start justify-between gap-2 mb-3">
                <p className="font-semibold text-gray-900 leading-tight">{c.nome}</p>
                <span className={`shrink-0 text-[11px] font-medium px-2 py-0.5 rounded-full ${SITUACAO_COR[c.situacao] ?? 'bg-gray-100 text-gray-600'}`}>
                  {SITUACAO[c.situacao] ?? c.situacao}
                </span>
              </div>
              <div className="space-y-1.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-gray-500">Custo total</span>
                  <span className="font-semibold text-gray-900">{brl(c.custo_total)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-gray-500">Preço mínimo de venda</span>
                  <span className="font-semibold text-amber-700">{brl(c.preco_minimo_venda)}</span>
                </div>
              </div>
              <div className="flex items-center justify-end mt-2 text-amber-600 text-xs font-medium">
                Ver detalhes <ChevronRight size={14} />
              </div>
            </Link>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Nova casa</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Nome *</label>
              <Input placeholder="Ex.: Casa 1 — Rua das Flores" value={form.nome}
                onChange={(e) => setForm((p) => ({ ...p, nome: e.target.value }))} />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Endereço</label>
              <Input placeholder="Opcional" value={form.endereco}
                onChange={(e) => setForm((p) => ({ ...p, endereco: e.target.value }))} />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Área construída (m²)</label>
              <Input inputMode="decimal" placeholder="Ex.: 120" value={form.area_construida}
                onChange={(e) => setForm((p) => ({ ...p, area_construida: e.target.value }))} />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Custo do terreno (R$)</label>
              <Input inputMode="decimal" placeholder="Ex.: 50.000" value={form.custo_terreno}
                onChange={(e) => setForm((p) => ({ ...p, custo_terreno: e.target.value }))} />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Aluguel esperado (R$/mês)</label>
              <Input inputMode="decimal" placeholder="Ex.: 1.200" value={form.aluguel_esperado}
                onChange={(e) => setForm((p) => ({ ...p, aluguel_esperado: e.target.value }))} />
            </div>
            {erro && <p className="text-red-500 text-xs">{erro}</p>}
            <div className="flex gap-3 pt-2">
              <Button variant="outline" className="flex-1" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button className="flex-1 bg-amber-600 hover:bg-amber-700 text-white" onClick={salvar} disabled={saving}>
                {saving ? 'Salvando...' : 'Criar casa'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
