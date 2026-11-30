'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Plus } from 'lucide-react'
import { qtd, parseNum } from '@/lib/obras'

type Consumo = {
  id: string; budget_item_id: string; descricao: string | null; unidade: string | null
  quantidade: number | null; data_consumo: string; responsavel: string | null; observacoes: string | null
}
type Leaf = { id: string; codigo: string | null; descricao: string; unidade: string | null }

export function ConsumoView({ projectId, canEdit }: { projectId: string; canEdit: boolean }) {
  const supabase = createClient()
  const [rows, setRows] = useState<Consumo[]>([])
  const [leaves, setLeaves] = useState<Leaf[]>([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)

  const load = useCallback(async () => {
    const [c, lv] = await Promise.all([
      supabase.schema('obras').from('material_consumptions')
        .select('id, budget_item_id, descricao, unidade, quantidade, data_consumo, responsavel, observacoes')
        .eq('project_id', projectId).order('data_consumo', { ascending: false }).order('created_at', { ascending: false }),
      supabase.schema('obras').from('v_budget_items')
        .select('id, codigo, descricao, unidade, tipo').eq('project_id', projectId).in('tipo', ['item', 'insumo']),
    ])
    setRows((c.data as Consumo[]) ?? [])
    setLeaves((lv.data as Leaf[]) ?? [])
    setLoading(false)
  }, [supabase, projectId])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- load assíncrono: setState ocorre após await
  useEffect(() => { load() }, [load])

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">O que foi aplicado na obra.</p>
        {canEdit && (
          <Button size="sm" onClick={() => setOpen(true)} className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 text-xs">
            <Plus size={14} /> Lançar consumo
          </Button>
        )}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <p className="text-sm text-gray-400 py-8 text-center">Carregando…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-gray-400 py-8 text-center">Nenhum consumo lançado.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {rows.map(r => {
              const estorno = (r.quantidade ?? 0) < 0
              return (
                <div key={r.id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm text-gray-800 break-words">{r.descricao ?? '—'}</p>
                      <p className="text-xs text-gray-500">
                        {new Date(r.data_consumo + 'T00:00').toLocaleDateString('pt-BR')}
                        {r.responsavel ? ` · ${r.responsavel}` : ''}
                      </p>
                    </div>
                    <span className={`text-sm font-medium shrink-0 ${estorno ? 'text-red-600' : 'text-gray-700'}`}>
                      {estorno ? 'estorno ' : ''}{qtd(r.quantidade)} {r.unidade ?? ''}
                    </span>
                  </div>
                  {r.observacoes && <p className="text-[11px] text-gray-400 mt-1">{r.observacoes}</p>}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {open && <LancarConsumoDialog projectId={projectId} leaves={leaves}
        onClose={() => setOpen(false)} onSaved={() => { setOpen(false); load() }} />}
    </div>
  )
}

function LancarConsumoDialog({ projectId, leaves, onClose, onSaved }: {
  projectId: string; leaves: Leaf[]; onClose: () => void; onSaved: () => void
}) {
  const supabase = createClient()
  const [budgetItemId, setBudgetItemId] = useState('')
  const [form, setForm] = useState({ quantidade: '', data_consumo: new Date().toISOString().slice(0, 10), responsavel: '', observacoes: '' })
  const [estorno, setEstorno] = useState(false)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')
  function setF(k: string, v: string) { setForm(p => ({ ...p, [k]: v })) }

  async function salvar() {
    const leaf = leaves.find(l => l.id === budgetItemId)
    if (!leaf) { setErro('Escolha um item do orçamento.'); return }
    const q = parseNum(form.quantidade)
    if (q === 0) { setErro('A quantidade não pode ser zero.'); return }
    setSaving(true); setErro('')
    const { error } = await supabase.schema('obras').from('material_consumptions').insert({
      project_id: projectId, budget_item_id: leaf.id,
      descricao: (leaf.codigo ? `${leaf.codigo} — ` : '') + leaf.descricao, unidade: leaf.unidade,
      quantidade: estorno ? -Math.abs(q) : q, data_consumo: form.data_consumo,
      responsavel: form.responsavel.trim() || null,
      observacoes: ((estorno ? '[ESTORNO] ' : '') + form.observacoes.trim()) || null,
    })
    if (error) { setErro(error.message); setSaving(false); return }
    setSaving(false); onSaved()
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Lançar consumo</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-2">
          <label className="flex items-start gap-2 text-xs text-gray-600 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">
            <input type="checkbox" checked={estorno} onChange={e => setEstorno(e.target.checked)} className="mt-0.5 rounded" />
            <span>Lançar como <b>estorno</b> (correção): a quantidade entra negativa, não exclui o consumo anterior.</span>
          </label>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Item do orçamento *</label>
            <select value={budgetItemId} onChange={e => setBudgetItemId(e.target.value)} className={inputCls}>
              <option value="">Selecione…</option>
              {leaves.map(l => <option key={l.id} value={l.id}>{(l.codigo ? `${l.codigo} — ` : '') + l.descricao}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Quantidade {estorno ? '(estorno)' : ''}</label>
              <Input value={form.quantidade} onChange={e => setF('quantidade', e.target.value)} inputMode="decimal" placeholder="0" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Data</label>
              <Input type="date" value={form.data_consumo} onChange={e => setF('data_consumo', e.target.value)} />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Responsável</label>
            <Input value={form.responsavel} onChange={e => setF('responsavel', e.target.value)} />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Observações</label>
            <textarea value={form.observacoes} onChange={e => setF('observacoes', e.target.value)} rows={2} className={inputCls} />
          </div>
          {erro && <p className="text-red-500 text-xs">{erro}</p>}
          <div className="flex gap-2 pt-1">
            <Button variant="outline" className="flex-1" onClick={onClose}>Cancelar</Button>
            <Button className="flex-1 bg-amber-600 hover:bg-amber-700 text-white" onClick={salvar} disabled={saving}>
              {saving ? 'Salvando…' : 'Lançar'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

const inputCls = 'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
