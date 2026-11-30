'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Plus, Check, X, CircleDot, Pencil } from 'lucide-react'
import { brl, parseNum, STATUS_DECISAO } from '@/lib/obras'

type Mov = {
  id: string; budget_item_id: string | null; valor: number
  justificativa: string; status: string; created_at: string
}
type ItemOpt = { id: string; codigo: string | null; descricao: string }
type Totais = { contingencia_inicial: number; contingencia_utilizada: number; contingencia_disponivel: number } | null

export function ContingenciaTab({ projectId, canEdit, isAdmin }: { projectId: string; canEdit: boolean; isAdmin: boolean }) {
  const supabase = createClient()
  const [totais, setTotais] = useState<Totais>(null)
  const [movs, setMovs] = useState<Mov[]>([])
  const [items, setItems] = useState<ItemOpt[]>([])
  const [contId, setContId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [editInicial, setEditInicial] = useState(false)
  const [erro, setErro] = useState('')

  const load = useCallback(async () => {
    const [tot, mv, it, cont] = await Promise.all([
      supabase.schema('obras').from('v_budget_project')
        .select('contingencia_inicial, contingencia_utilizada, contingencia_disponivel')
        .eq('project_id', projectId).maybeSingle(),
      supabase.schema('obras').from('contingency_movements')
        .select('id, budget_item_id, valor, justificativa, status, created_at')
        .eq('project_id', projectId).order('created_at', { ascending: false }),
      supabase.schema('obras').from('budget_items').select('id, codigo, descricao').eq('project_id', projectId),
      supabase.schema('obras').from('contingency').select('id').eq('project_id', projectId).maybeSingle(),
    ])
    setTotais((tot.data as Totais) ?? null)
    setMovs((mv.data as Mov[]) ?? [])
    setItems((it.data as ItemOpt[]) ?? [])
    setContId((cont.data as { id: string } | null)?.id ?? null)
    setLoading(false)
  }, [supabase, projectId])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- load assíncrono: setState ocorre após await, não no corpo síncrono
  useEffect(() => { load() }, [load])

  function itemLabel(id: string | null) {
    if (!id) return '—'
    const i = items.find(x => x.id === id)
    return i ? `${i.codigo ? i.codigo + ' · ' : ''}${i.descricao}` : '—'
  }

  async function decidir(row: Mov, status: 'aprovado' | 'recusado') {
    setErro('')
    const { error } = await supabase.schema('obras').from('contingency_movements')
      .update({ status }).eq('id', row.id)
    if (error) { setErro(error.message); return }
    load()
  }

  return (
    <div className="space-y-4">
      {/* Resumo */}
      <div className="grid grid-cols-3 gap-2">
        <Card titulo="Inicial" valor={brl(totais?.contingencia_inicial)} />
        <Card titulo="Utilizada" valor={brl(totais?.contingencia_utilizada)} />
        <Card titulo="Disponível" valor={brl(totais?.contingencia_disponivel)} destaque />
      </div>

      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">Uso da contingência</p>
        {canEdit && (
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setEditInicial(true)} className="gap-1.5 text-xs">
              <Pencil size={13} /> Valor inicial
            </Button>
            <Button size="sm" onClick={() => setOpen(true)} className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 text-xs">
              <Plus size={14} /> Usar
            </Button>
          </div>
        )}
      </div>

      {erro && <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3 py-2">{erro}</div>}

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <p className="text-sm text-gray-400 py-8 text-center">Carregando…</p>
        ) : movs.length === 0 ? (
          <p className="text-sm text-gray-400 py-8 text-center">Nenhum uso de contingência registrado.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {movs.map(m => (
              <div key={m.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-gray-900">{brl(m.valor)}</p>
                    <p className="text-xs text-gray-400 mt-0.5 truncate">Item: {itemLabel(m.budget_item_id)}</p>
                    <p className="text-xs text-gray-500 mt-0.5 break-words">{m.justificativa}</p>
                  </div>
                  <StatusBadge status={m.status} />
                </div>
                {m.status === 'pendente' && (
                  <div className="mt-2 border-t border-gray-100 pt-2">
                    {isAdmin ? (
                      <div className="flex gap-1.5 justify-end">
                        <Button size="xs" onClick={() => decidir(m, 'aprovado')} className="bg-green-600 hover:bg-green-700 text-white gap-1 text-xs">
                          <Check size={13} /> Aprovar
                        </Button>
                        <Button size="xs" variant="outline" onClick={() => decidir(m, 'recusado')} className="gap-1 text-xs">
                          <X size={13} /> Recusar
                        </Button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-gray-400 text-right">Aguardando administrador/diretor</p>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {open && (
        <UsarDialog projectId={projectId} items={items}
          onClose={() => setOpen(false)} onSaved={() => { setOpen(false); load() }} />
      )}
      {editInicial && (
        <ValorInicialDialog projectId={projectId} contId={contId} atual={totais?.contingencia_inicial ?? 0}
          onClose={() => setEditInicial(false)} onSaved={() => { setEditInicial(false); load() }} />
      )}
    </div>
  )
}

function Card({ titulo, valor, destaque }: { titulo: string; valor: string; destaque?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 ${destaque ? 'bg-amber-50 border-amber-200' : 'bg-white border-gray-200'}`}>
      <p className="text-[11px] text-gray-500 leading-tight">{titulo}</p>
      <p className={`text-sm font-bold mt-0.5 break-words ${destaque ? 'text-amber-700' : 'text-gray-900'}`}>{valor}</p>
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

function UsarDialog({ projectId, items, onClose, onSaved }: {
  projectId: string; items: ItemOpt[]; onClose: () => void; onSaved: () => void
}) {
  const supabase = createClient()
  const [form, setForm] = useState({ budget_item_id: '', valor: '', justificativa: '' })
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')
  function setF(k: string, v: string) { setForm(p => ({ ...p, [k]: v })) }

  async function salvar() {
    if (!form.budget_item_id) { setErro('Escolha o item do orçamento que recebe a contingência.'); return }
    if (!form.justificativa.trim()) { setErro('A justificativa é obrigatória.'); return }
    const valor = parseNum(form.valor)
    if (valor === 0) { setErro('O valor não pode ser zero.'); return }
    setSaving(true); setErro('')
    const { error } = await supabase.schema('obras').from('contingency_movements').insert({
      project_id: projectId,
      budget_item_id: form.budget_item_id,
      valor,
      justificativa: form.justificativa.trim(),
      status: 'pendente',
    })
    if (error) { setErro(error.message); setSaving(false); return }
    setSaving(false); onSaved()
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Usar contingência</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-2">
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Item do orçamento *</label>
            <select value={form.budget_item_id} onChange={e => setF('budget_item_id', e.target.value)} className={inputCls}>
              <option value="">Escolha o item…</option>
              {items.map(i => <option key={i.id} value={i.id}>{i.codigo ? i.codigo + ' · ' : ''}{i.descricao}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Valor a transferir *</label>
            <Input value={form.valor} onChange={e => setF('valor', e.target.value)} inputMode="decimal" placeholder="0,00" />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Justificativa *</label>
            <textarea value={form.justificativa} onChange={e => setF('justificativa', e.target.value)} rows={3} className={inputCls}
              placeholder="Por que a contingência está sendo usada neste item" />
          </div>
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

function ValorInicialDialog({ projectId, contId, atual, onClose, onSaved }: {
  projectId: string; contId: string | null; atual: number; onClose: () => void; onSaved: () => void
}) {
  const supabase = createClient()
  const [valor, setValor] = useState(atual ? String(atual).replace('.', ',') : '')
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')

  async function salvar() {
    setSaving(true); setErro('')
    const valor_inicial = parseNum(valor)
    const q = contId
      ? supabase.schema('obras').from('contingency').update({ valor_inicial }).eq('id', contId)
      : supabase.schema('obras').from('contingency').insert({ project_id: projectId, valor_inicial })
    const { error } = await q
    if (error) { setErro(error.message); setSaving(false); return }
    setSaving(false); onSaved()
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Valor inicial da contingência</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-2">
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Valor inicial</label>
            <Input value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal" placeholder="0,00" />
          </div>
          {erro && <p className="text-red-500 text-xs">{erro}</p>}
          <div className="flex gap-2 pt-1">
            <Button variant="outline" className="flex-1" onClick={onClose}>Cancelar</Button>
            <Button className="flex-1 bg-amber-600 hover:bg-amber-700 text-white" onClick={salvar} disabled={saving}>
              {saving ? 'Salvando…' : 'Salvar'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

const inputCls = 'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
