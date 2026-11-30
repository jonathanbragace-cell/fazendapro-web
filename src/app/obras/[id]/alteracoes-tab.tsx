'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Plus, Check, X, CircleDot } from 'lucide-react'
import { brl, parseNum, TIPO_ALTERACAO, STATUS_DECISAO } from '@/lib/obras'

type Change = {
  id: string; tipo: string; descricao: string; budget_item_id: string | null
  valor_anterior: number; valor_novo: number; diferenca: number
  motivo: string | null; status: string; aprovado_por_cliente: boolean; created_at: string
}
type ItemOpt = { id: string; codigo: string | null; descricao: string; tipo: string }

export function AlteracoesTab({ projectId, canEdit, isAdmin }: { projectId: string; canEdit: boolean; isAdmin: boolean }) {
  const supabase = createClient()
  const [rows, setRows] = useState<Change[]>([])
  const [items, setItems] = useState<ItemOpt[]>([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [erro, setErro] = useState('')

  const load = useCallback(async () => {
    const [ch, it] = await Promise.all([
      supabase.schema('obras').from('budget_changes')
        .select('id, tipo, descricao, budget_item_id, valor_anterior, valor_novo, diferenca, motivo, status, aprovado_por_cliente, created_at')
        .eq('project_id', projectId).order('created_at', { ascending: false }),
      supabase.schema('obras').from('budget_items').select('id, codigo, descricao, tipo').eq('project_id', projectId),
    ])
    setRows((ch.data as Change[]) ?? [])
    setItems((it.data as ItemOpt[]) ?? [])
    setLoading(false)
  }, [supabase, projectId])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- load assíncrono: setState ocorre após await, não no corpo síncrono
  useEffect(() => { load() }, [load])

  function itemLabel(id: string | null) {
    if (!id) return null
    const i = items.find(x => x.id === id)
    return i ? `${i.codigo ? i.codigo + ' · ' : ''}${i.descricao}` : null
  }

  // Marca/desmarca "aprovado pelo cliente" (permitido enquanto pendente)
  async function setCliente(row: Change, val: boolean) {
    setErro('')
    const { error } = await supabase.schema('obras').from('budget_changes')
      .update({ aprovado_por_cliente: val }).eq('id', row.id)
    if (error) { setErro(error.message); return }
    load()
  }

  async function decidir(row: Change, status: 'aprovado' | 'recusado') {
    setErro('')
    if (status === 'aprovado' && !row.aprovado_por_cliente) {
      setErro('Para aprovar, marque antes "aprovado pelo cliente".')
      return
    }
    const { error } = await supabase.schema('obras').from('budget_changes')
      .update({ status }).eq('id', row.id)
    if (error) { setErro(error.message); return } // mensagem do banco em pt (ex.: só admin aprova)
    load()
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">Alterações e extras do cliente</p>
        {canEdit && (
          <Button size="sm" onClick={() => setOpen(true)} className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 text-xs">
            <Plus size={14} /> Nova
          </Button>
        )}
      </div>

      {erro && <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3 py-2">{erro}</div>}

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <p className="text-sm text-gray-400 py-8 text-center">Carregando…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-gray-400 py-8 text-center">Nenhuma alteração ou extra registrado.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {rows.map(r => (
              <div key={r.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] uppercase font-semibold text-amber-700 bg-amber-50 rounded px-1.5 py-0.5">{TIPO_ALTERACAO[r.tipo]}</span>
                      <span className="text-sm font-medium text-gray-900 break-words">{r.descricao}</span>
                    </div>
                    {itemLabel(r.budget_item_id) && (
                      <p className="text-xs text-gray-400 mt-0.5 truncate">Item: {itemLabel(r.budget_item_id)}</p>
                    )}
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-gray-500">
                      <span>{brl(r.valor_anterior)} → {brl(r.valor_novo)}</span>
                      <span className={`font-semibold ${r.diferenca >= 0 ? 'text-gray-700' : 'text-green-700'}`}>
                        {r.diferenca >= 0 ? '+' : ''}{brl(r.diferenca)}
                      </span>
                    </div>
                    {r.motivo && <p className="text-xs text-gray-400 mt-0.5 break-words">{r.motivo}</p>}
                  </div>
                  <StatusBadge status={r.status} />
                </div>

                {/* Decisão (só pendente) */}
                {r.status === 'pendente' && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-2">
                    <label className="flex items-center gap-1.5 text-xs text-gray-600">
                      <input type="checkbox" checked={r.aprovado_por_cliente}
                        disabled={!isAdmin}
                        onChange={e => setCliente(r, e.target.checked)} className="rounded" />
                      Aprovado pelo cliente
                    </label>
                    {isAdmin ? (
                      <div className="flex gap-1.5 ml-auto">
                        <Button size="xs" onClick={() => decidir(r, 'aprovado')} disabled={!r.aprovado_por_cliente}
                          className="bg-green-600 hover:bg-green-700 text-white gap-1 text-xs disabled:opacity-40">
                          <Check size={13} /> Aprovar
                        </Button>
                        <Button size="xs" variant="outline" onClick={() => decidir(r, 'recusado')} className="gap-1 text-xs">
                          <X size={13} /> Recusar
                        </Button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-gray-400 ml-auto">Aguardando administrador/diretor</span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {open && (
        <NovaAlteracaoDialog projectId={projectId} items={items}
          onClose={() => setOpen(false)} onSaved={() => { setOpen(false); load() }} />
      )}
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    pendente: 'text-amber-700 bg-amber-50 border-amber-200',
    aprovado: 'text-green-700 bg-green-50 border-green-200',
    recusado: 'text-gray-500 bg-gray-50 border-gray-200',
  }
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-medium rounded-full px-2 py-0.5 border shrink-0 ${map[status] ?? map.pendente}`}>
      <CircleDot size={10} /> {STATUS_DECISAO[status] ?? status}
    </span>
  )
}

function NovaAlteracaoDialog({ projectId, items, onClose, onSaved }: {
  projectId: string; items: ItemOpt[]; onClose: () => void; onSaved: () => void
}) {
  const supabase = createClient()
  const [form, setForm] = useState({
    tipo: 'alteracao', budget_item_id: '', descricao: '',
    valor_anterior: '', valor_novo: '', motivo: '', aprovado_por_cliente: false,
  })
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')
  function setF(k: string, v: string | boolean) { setForm(p => ({ ...p, [k]: v })) }

  async function salvar() {
    if (!form.descricao.trim()) { setErro('Descrição é obrigatória.'); return }
    setSaving(true); setErro('')
    const { error } = await supabase.schema('obras').from('budget_changes').insert({
      project_id: projectId,
      tipo: form.tipo,
      budget_item_id: form.budget_item_id || null,
      descricao: form.descricao.trim(),
      valor_anterior: parseNum(form.valor_anterior),
      valor_novo: parseNum(form.valor_novo),
      motivo: form.motivo.trim() || null,
      aprovado_por_cliente: form.aprovado_por_cliente,
      status: 'pendente',
    })
    if (error) { setErro(error.message); setSaving(false); return }
    setSaving(false); onSaved()
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Nova alteração / extra</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-2">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Tipo</label>
              <select value={form.tipo} onChange={e => setF('tipo', e.target.value)} className={inputCls}>
                <option value="alteracao">Alteração</option>
                <option value="extra">Extra</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Item do orçamento</label>
              <select value={form.budget_item_id} onChange={e => setF('budget_item_id', e.target.value)} className={inputCls}>
                <option value="">— (sem item)</option>
                {items.map(i => <option key={i.id} value={i.id}>{i.codigo ? i.codigo + ' · ' : ''}{i.descricao}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Descrição *</label>
            <Input value={form.descricao} onChange={e => setF('descricao', e.target.value)} placeholder="O que muda" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Valor anterior</label>
              <Input value={form.valor_anterior} onChange={e => setF('valor_anterior', e.target.value)} inputMode="decimal" placeholder="0,00" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Valor novo</label>
              <Input value={form.valor_novo} onChange={e => setF('valor_novo', e.target.value)} inputMode="decimal" placeholder="0,00" />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Motivo</label>
            <textarea value={form.motivo} onChange={e => setF('motivo', e.target.value)} rows={2} className={inputCls} />
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={form.aprovado_por_cliente}
              onChange={e => setF('aprovado_por_cliente', e.target.checked)} className="rounded" />
            Aprovado pelo cliente
          </label>
          {erro && <p className="text-red-500 text-xs">{erro}</p>}
          <div className="flex gap-2 pt-1">
            <Button variant="outline" className="flex-1" onClick={onClose}>Cancelar</Button>
            <Button className="flex-1 bg-amber-600 hover:bg-amber-700 text-white" onClick={salvar} disabled={saving}>
              {saving ? 'Salvando…' : 'Registrar'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

const inputCls = 'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
