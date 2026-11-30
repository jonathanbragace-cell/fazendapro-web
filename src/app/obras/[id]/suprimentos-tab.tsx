'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Plus, ChevronRight, ClipboardList, PackageCheck, Boxes } from 'lucide-react'
import { STATUS_REQUISICAO, PRIORIDADE } from '@/lib/obras'
import { RequisicaoDetail } from './requisicao-detail'
import { PedidosView } from './pedidos-view'
import { ConsumoView } from './consumo-view'

type Req = {
  id: string; numero: number; titulo: string; status: string
  prioridade: string; prazo_desejado: string | null; observacoes: string | null
}
type SubView = 'requisicoes' | 'pedidos' | 'consumo'

export function SuprimentosTab({ projectId, canEdit, isAdmin }: { projectId: string; canEdit: boolean; isAdmin: boolean }) {
  const [view, setView] = useState<SubView>('requisicoes')
  const [reqId, setReqId] = useState<string | null>(null)

  if (reqId) {
    return <RequisicaoDetail projectId={projectId} requestId={reqId} canEdit={canEdit} isAdmin={isAdmin}
      onBack={() => setReqId(null)} onGoPedidos={() => { setReqId(null); setView('pedidos') }} />
  }

  const subs: { id: SubView; label: string; icon: typeof ClipboardList }[] = [
    { id: 'requisicoes', label: 'Requisições', icon: ClipboardList },
    { id: 'pedidos', label: 'Pedidos', icon: PackageCheck },
    { id: 'consumo', label: 'Consumo', icon: Boxes },
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {subs.map(s => {
          const Icon = s.icon
          const active = view === s.id
          return (
            <button key={s.id} onClick={() => setView(s.id)}
              className={`inline-flex items-center gap-1.5 text-xs font-medium rounded-lg px-3 py-1.5 border transition-colors ${
                active ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-gray-600 border-gray-200 hover:border-amber-300'
              }`}>
              <Icon size={14} /> {s.label}
            </button>
          )
        })}
      </div>

      {view === 'requisicoes' ? (
        <RequisicoesList projectId={projectId} canEdit={canEdit} onOpen={setReqId} />
      ) : view === 'pedidos' ? (
        <PedidosView projectId={projectId} canEdit={canEdit} />
      ) : (
        <ConsumoView projectId={projectId} canEdit={canEdit} />
      )}
    </div>
  )
}

function RequisicoesList({ projectId, canEdit, onOpen }: { projectId: string; canEdit: boolean; onOpen: (id: string) => void }) {
  const supabase = createClient()
  const [rows, setRows] = useState<Req[]>([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)

  const load = useCallback(async () => {
    const { data } = await supabase.schema('obras').from('purchase_requests')
      .select('id, numero, titulo, status, prioridade, prazo_desejado, observacoes')
      .eq('project_id', projectId).order('numero', { ascending: false })
    setRows((data as Req[]) ?? [])
    setLoading(false)
  }, [supabase, projectId])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- load assíncrono: setState ocorre após await
  useEffect(() => { load() }, [load])

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">O que a obra precisa comprar</p>
        {canEdit && (
          <Button size="sm" onClick={() => setOpen(true)} className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 text-xs">
            <Plus size={14} /> Nova requisição
          </Button>
        )}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <p className="text-sm text-gray-400 py-8 text-center">Carregando…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-gray-400 py-8 text-center">Nenhuma requisição ainda.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {rows.map(r => (
              <button key={r.id} onClick={() => onOpen(r.id)}
                className="w-full text-left px-4 py-3 hover:bg-gray-50 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-gray-400">#{r.numero}</span>
                    <span className="text-sm font-semibold text-gray-900 break-words">{r.titulo}</span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-500">
                    <ReqStatus status={r.status} />
                    <span>Prioridade: {PRIORIDADE[r.prioridade] ?? r.prioridade}</span>
                    {r.prazo_desejado && <span>Prazo: {new Date(r.prazo_desejado + 'T00:00').toLocaleDateString('pt-BR')}</span>}
                  </div>
                </div>
                <ChevronRight size={16} className="text-gray-300 shrink-0" />
              </button>
            ))}
          </div>
        )}
      </div>

      {open && <NovaRequisicaoDialog projectId={projectId} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); load() }} />}
    </div>
  )
}

export function ReqStatus({ status }: { status: string }) {
  const map: Record<string, string> = {
    aberta: 'text-blue-700 bg-blue-50 border-blue-200',
    cotando: 'text-amber-700 bg-amber-50 border-amber-200',
    fechada: 'text-green-700 bg-green-50 border-green-200',
    cancelada: 'text-gray-500 bg-gray-50 border-gray-200',
  }
  return (
    <span className={`inline-flex items-center text-[11px] font-medium rounded-full px-2 py-0.5 border ${map[status] ?? map.aberta}`}>
      {STATUS_REQUISICAO[status] ?? status}
    </span>
  )
}

function NovaRequisicaoDialog({ projectId, onClose, onSaved }: { projectId: string; onClose: () => void; onSaved: () => void }) {
  const supabase = createClient()
  const [form, setForm] = useState({ titulo: '', prioridade: 'normal', prazo_desejado: '', observacoes: '' })
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')
  function setF(k: string, v: string) { setForm(p => ({ ...p, [k]: v })) }

  async function salvar() {
    if (!form.titulo.trim()) { setErro('O título é obrigatório.'); return }
    setSaving(true); setErro('')
    // próximo número da obra
    const { data: ult } = await supabase.schema('obras').from('purchase_requests')
      .select('numero').eq('project_id', projectId).order('numero', { ascending: false }).limit(1).maybeSingle()
    const numero = ((ult as { numero: number } | null)?.numero ?? 0) + 1
    const { error } = await supabase.schema('obras').from('purchase_requests').insert({
      project_id: projectId, numero, titulo: form.titulo.trim(), prioridade: form.prioridade,
      prazo_desejado: form.prazo_desejado || null, observacoes: form.observacoes.trim() || null,
    })
    if (error) { setErro(error.message); setSaving(false); return }
    setSaving(false); onSaved()
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Nova requisição</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-2">
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Título *</label>
            <Input value={form.titulo} onChange={e => setF('titulo', e.target.value)} placeholder="Ex.: Material de fundação" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Prioridade</label>
              <select value={form.prioridade} onChange={e => setF('prioridade', e.target.value)} className={inputCls}>
                {Object.entries(PRIORIDADE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Prazo desejado</label>
              <Input type="date" value={form.prazo_desejado} onChange={e => setF('prazo_desejado', e.target.value)} />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Observações</label>
            <textarea value={form.observacoes} onChange={e => setF('observacoes', e.target.value)} rows={2} className={inputCls} />
          </div>
          {erro && <p className="text-red-500 text-xs">{erro}</p>}
          <div className="flex gap-2 pt-1">
            <Button variant="outline" className="flex-1" onClick={onClose}>Cancelar</Button>
            <Button className="flex-1 bg-amber-600 hover:bg-amber-700 text-white" onClick={salvar} disabled={saving}>
              {saving ? 'Salvando…' : 'Criar'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

const inputCls = 'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
