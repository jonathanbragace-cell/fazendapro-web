'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ArrowLeft, ChevronRight, Send, Ban, PackagePlus, Truck } from 'lucide-react'
import { brl, qtd, parseNum, fornecedorNome, STATUS_PEDIDO, STATUS_ENTREGA } from '@/lib/obras'

type Supplier = { id: string; razao_social: string | null; fantasia: string | null }
type Order = {
  id: string; numero: number; status: string; condicoes_pagamento: string | null
  prazo_entrega: string | null; frete: number | null; motivo_cancelamento: string | null
  observacoes: string | null; created_at: string; suppliers?: Supplier | null
}
type OrderItem = {
  id: string; budget_item_id: string; descricao: string | null; unidade: string | null
  quantidade: number | null; preco_unitario: number | null; total: number | null
}
type Delivery = {
  id: string; data_recebimento: string; nota_fiscal: string | null; status: string
  recebido_por: string | null; observacoes: string | null
  delivery_items?: { id: string; descricao: string | null; unidade: string | null; quantidade: number | null }[]
}

export function PedidosView({ projectId, canEdit }: { projectId: string; canEdit: boolean }) {
  const supabase = createClient()
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [openId, setOpenId] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data } = await supabase.schema('obras').from('purchase_orders')
      .select('id, numero, status, condicoes_pagamento, prazo_entrega, frete, motivo_cancelamento, observacoes, created_at, suppliers(id, razao_social, fantasia)')
      .eq('project_id', projectId).order('numero', { ascending: false })
    setOrders((data as unknown as Order[]) ?? [])
    setLoading(false)
  }, [supabase, projectId])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- load assíncrono: setState ocorre após await
  useEffect(() => { load() }, [load])

  if (openId) {
    return <PedidoDetail projectId={projectId} orderId={openId} canEdit={canEdit}
      onBack={() => { setOpenId(null); load() }} />
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-500">Pedidos nascem da cotação escolhida na requisição.</p>
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <p className="text-sm text-gray-400 py-8 text-center">Carregando…</p>
        ) : orders.length === 0 ? (
          <p className="text-sm text-gray-400 py-8 text-center">Nenhum pedido ainda.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {orders.map(o => (
              <button key={o.id} onClick={() => setOpenId(o.id)} className="w-full text-left px-4 py-3 hover:bg-gray-50 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-gray-400">Pedido #{o.numero}</span>
                    <span className="text-sm font-semibold text-gray-900 break-words">{fornecedorNome(o.suppliers)}</span>
                  </div>
                  <div className="mt-0.5"><PedidoStatus status={o.status} /></div>
                </div>
                <ChevronRight size={16} className="text-gray-300 shrink-0" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export function PedidoStatus({ status }: { status: string }) {
  const map: Record<string, string> = {
    rascunho: 'text-gray-600 bg-gray-50 border-gray-200',
    emitido: 'text-blue-700 bg-blue-50 border-blue-200',
    recebido_parcial: 'text-amber-700 bg-amber-50 border-amber-200',
    recebido: 'text-green-700 bg-green-50 border-green-200',
    cancelado: 'text-red-600 bg-red-50 border-red-200',
  }
  return (
    <span className={`inline-flex items-center text-[11px] font-medium rounded-full px-2 py-0.5 border ${map[status] ?? map.rascunho}`}>
      {STATUS_PEDIDO[status] ?? status}
    </span>
  )
}

function PedidoDetail({ projectId, orderId, canEdit, onBack }: {
  projectId: string; orderId: string; canEdit: boolean; onBack: () => void
}) {
  const supabase = createClient()
  const [order, setOrder] = useState<Order | null>(null)
  const [items, setItems] = useState<OrderItem[]>([])
  const [deliveries, setDeliveries] = useState<Delivery[]>([])
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [cancelar, setCancelar] = useState(false)
  const [entrada, setEntrada] = useState(false)

  const load = useCallback(async () => {
    const [o, it, dl] = await Promise.all([
      supabase.schema('obras').from('purchase_orders')
        .select('id, numero, status, condicoes_pagamento, prazo_entrega, frete, motivo_cancelamento, observacoes, created_at, suppliers(id, razao_social, fantasia)')
        .eq('id', orderId).maybeSingle(),
      supabase.schema('obras').from('purchase_order_items')
        .select('id, budget_item_id, descricao, unidade, quantidade, preco_unitario, total')
        .eq('order_id', orderId).order('created_at'),
      supabase.schema('obras').from('deliveries')
        .select('id, data_recebimento, nota_fiscal, status, recebido_por, observacoes, delivery_items(id, descricao, unidade, quantidade)')
        .eq('purchase_order_id', orderId).order('created_at', { ascending: false }),
    ])
    setOrder((o.data as unknown as Order) ?? null)
    setItems((it.data as OrderItem[]) ?? [])
    setDeliveries((dl.data as Delivery[]) ?? [])
    setLoading(false)
  }, [supabase, orderId])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- load assíncrono: setState ocorre após await
  useEffect(() => { load() }, [load])

  async function emitir() {
    setErro('')
    const { error } = await supabase.schema('obras').from('purchase_orders').update({ status: 'emitido' }).eq('id', orderId)
    if (error) { setErro(error.message); return }
    load()
  }
  async function confirmarCancelar(motivo: string) {
    setErro('')
    const { error } = await supabase.schema('obras').from('purchase_orders')
      .update({ status: 'cancelado', motivo_cancelamento: motivo.trim() || null }).eq('id', orderId)
    if (error) { setErro(error.message); return }
    setCancelar(false); load()
  }

  if (loading) return <p className="text-sm text-gray-400 py-8 text-center">Carregando…</p>
  if (!order) return (
    <div className="space-y-3">
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700"><ArrowLeft size={15} /> Pedidos</button>
      <p className="text-sm text-gray-400 py-8 text-center">Pedido não encontrado.</p>
    </div>
  )

  const total = items.reduce((s, i) => s + (i.total ?? 0), 0) + (order.frete ?? 0)
  const podeEmitir = canEdit && order.status === 'rascunho'
  const podeCancelar = canEdit && (order.status === 'rascunho' || order.status === 'emitido' || order.status === 'recebido_parcial')
  const podeEntrada = canEdit && (order.status === 'emitido' || order.status === 'recebido_parcial')

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700"><ArrowLeft size={15} /> Pedidos</button>

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-gray-900 break-words">Pedido #{order.numero}</h2>
          <p className="text-sm text-gray-500">{fornecedorNome(order.suppliers)}</p>
          <div className="mt-1"><PedidoStatus status={order.status} /></div>
        </div>
      </div>

      {order.status === 'cancelado' && order.motivo_cancelamento && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3 py-2">
          <b>Cancelado:</b> {order.motivo_cancelamento}
        </div>
      )}
      {erro && <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3 py-2">{erro}</div>}

      {/* Itens — preço vem da cotação, não editável */}
      <section className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-800">Itens do pedido</h3>
          <span className="text-xs text-gray-400">preços da cotação</span>
        </div>
        <div className="divide-y divide-gray-100">
          {items.map(i => (
            <div key={i.id} className="px-4 py-2.5 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm text-gray-800 break-words">{i.descricao ?? '—'}</p>
                <p className="text-xs text-gray-500">{qtd(i.quantidade)} {i.unidade ?? ''} × {brl(i.preco_unitario)}</p>
              </div>
              <span className="text-sm font-medium text-gray-700 shrink-0">{brl(i.total)}</span>
            </div>
          ))}
        </div>
        <div className="px-4 py-3 border-t border-gray-100 flex items-center justify-between bg-gray-50/50">
          <span className="text-xs text-gray-500">Frete {brl(order.frete)} · Pagto {order.condicoes_pagamento || '—'}</span>
          <span className="text-sm font-bold text-gray-900">{brl(total)}</span>
        </div>
      </section>

      {/* Ações */}
      {(podeEmitir || podeCancelar || podeEntrada) && (
        <div className="flex flex-wrap gap-2">
          {podeEmitir && (
            <Button size="sm" onClick={emitir} className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 text-xs">
              <Send size={14} /> Emitir pedido
            </Button>
          )}
          {podeEntrada && (
            <Button size="sm" onClick={() => setEntrada(true)} className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 text-xs">
              <PackagePlus size={14} /> Registrar entrada
            </Button>
          )}
          {podeCancelar && (
            <Button size="sm" variant="outline" onClick={() => setCancelar(true)} className="gap-1.5 text-xs text-red-600 border-red-200 hover:bg-red-50">
              <Ban size={14} /> Cancelar pedido
            </Button>
          )}
        </div>
      )}

      {/* Entregas */}
      <section className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2">
          <Truck size={15} className="text-gray-400" />
          <h3 className="text-sm font-semibold text-gray-800">Entradas de material</h3>
        </div>
        {deliveries.length === 0 ? (
          <p className="text-sm text-gray-400 py-6 text-center">Nenhuma entrada registrada.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {deliveries.map(d => (
              <div key={d.id} className="px-4 py-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-sm font-medium text-gray-800">{new Date(d.data_recebimento + 'T00:00').toLocaleDateString('pt-BR')}</span>
                  <span className="text-xs text-gray-500">
                    {STATUS_ENTREGA[d.status] ?? d.status}{d.nota_fiscal ? ` · NF ${d.nota_fiscal}` : ''}
                  </span>
                </div>
                <div className="mt-1 space-y-0.5">
                  {(d.delivery_items ?? []).map(di => (
                    <div key={di.id} className="text-xs text-gray-500 flex justify-between gap-2">
                      <span className="break-words min-w-0">{di.descricao ?? '—'}</span>
                      <span className={`shrink-0 ${(di.quantidade ?? 0) < 0 ? 'text-red-600' : ''}`}>
                        {(di.quantidade ?? 0) < 0 ? 'estorno ' : ''}{qtd(di.quantidade)} {di.unidade ?? ''}
                      </span>
                    </div>
                  ))}
                </div>
                {d.observacoes && <p className="text-[11px] text-gray-400 mt-1">{d.observacoes}</p>}
              </div>
            ))}
          </div>
        )}
      </section>

      {cancelar && <CancelarDialog onClose={() => setCancelar(false)} onConfirm={confirmarCancelar} />}
      {entrada && (
        <EntradaDialog projectId={projectId} orderId={orderId} items={items}
          onClose={() => setEntrada(false)} onSaved={() => { setEntrada(false); load() }} />
      )}
    </div>
  )
}

function CancelarDialog({ onClose, onConfirm }: { onClose: () => void; onConfirm: (motivo: string) => void }) {
  const [motivo, setMotivo] = useState('')
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Cancelar pedido</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-2">
          <p className="text-sm text-gray-600">O pedido fica registrado como cancelado (não é excluído). Informe o motivo.</p>
          <textarea value={motivo} onChange={e => setMotivo(e.target.value)} rows={3} className={inputCls} placeholder="Motivo do cancelamento" />
          <div className="flex gap-2 pt-1">
            <Button variant="outline" className="flex-1" onClick={onClose}>Voltar</Button>
            <Button className="flex-1 bg-red-600 hover:bg-red-700 text-white" onClick={() => onConfirm(motivo)}>Cancelar pedido</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function EntradaDialog({ projectId, orderId, items, onClose, onSaved }: {
  projectId: string; orderId: string; items: OrderItem[]
  onClose: () => void; onSaved: () => void
}) {
  const supabase = createClient()
  const [cab, setCab] = useState({ data_recebimento: new Date().toISOString().slice(0, 10), nota_fiscal: '', status: 'completa', observacoes: '' })
  const [sel, setSel] = useState<Record<string, { on: boolean; qtd: string }>>(
    () => Object.fromEntries(items.map(i => [i.id, { on: false, qtd: i.quantidade != null ? String(i.quantidade).replace('.', ',') : '' }]))
  )
  const [estorno, setEstorno] = useState(false)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')

  function setLinha(id: string, patch: Partial<{ on: boolean; qtd: string }>) {
    setSel(p => ({ ...p, [id]: { ...p[id], ...patch } }))
  }

  async function salvar() {
    const escolhidos = items.filter(i => sel[i.id]?.on)
    if (escolhidos.length === 0) { setErro('Selecione ao menos um item.'); return }
    for (const i of escolhidos) {
      if (parseNum(sel[i.id].qtd) === 0) { setErro('Quantidade não pode ser zero.'); return }
    }
    setSaving(true); setErro('')
    const { data: d, error } = await supabase.schema('obras').from('deliveries').insert({
      project_id: projectId, purchase_order_id: orderId, data_recebimento: cab.data_recebimento,
      nota_fiscal: cab.nota_fiscal.trim() || null, status: cab.status,
      observacoes: (estorno ? '[ESTORNO] ' : '') + cab.observacoes.trim() || null,
    }).select('id').single()
    if (error || !d) { setErro(error?.message ?? 'Falha ao registrar entrada.'); setSaving(false); return }
    const linhas = escolhidos.map(i => {
      const q = parseNum(sel[i.id].qtd)
      return {
        delivery_id: (d as { id: string }).id, purchase_order_item_id: i.id, project_id: projectId,
        budget_item_id: i.budget_item_id, descricao: i.descricao, unidade: i.unidade,
        quantidade: estorno ? -Math.abs(q) : q,
      }
    })
    const { error: e2 } = await supabase.schema('obras').from('delivery_items').insert(linhas)
    if (e2) { setErro(e2.message); setSaving(false); return }
    setSaving(false); onSaved()
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md max-h-[88vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Registrar entrada</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-2">
          <label className="flex items-start gap-2 text-xs text-gray-600 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">
            <input type="checkbox" checked={estorno} onChange={e => setEstorno(e.target.checked)} className="mt-0.5 rounded" />
            <span>Lançar como <b>estorno</b> (correção): a quantidade entra negativa, não exclui a entrada anterior.</span>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Data</label>
              <Input type="date" value={cab.data_recebimento} onChange={e => setCab(c => ({ ...c, data_recebimento: e.target.value }))} />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Situação</label>
              <select value={cab.status} onChange={e => setCab(c => ({ ...c, status: e.target.value }))} className={inputCls}>
                {Object.entries(STATUS_ENTREGA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Nota fiscal</label>
            <Input value={cab.nota_fiscal} onChange={e => setCab(c => ({ ...c, nota_fiscal: e.target.value }))} />
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-gray-600">Itens recebidos</p>
            {items.map(i => {
              const s = sel[i.id]
              return (
                <div key={i.id} className={`border rounded-lg p-2.5 ${s?.on ? 'border-amber-300 bg-amber-50/40' : 'border-gray-150'}`}>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={s?.on ?? false} onChange={e => setLinha(i.id, { on: e.target.checked })} className="rounded" />
                    <span className="text-xs text-gray-800 break-words min-w-0 flex-1">{i.descricao ?? '—'}</span>
                  </label>
                  {s?.on && (
                    <div className="mt-2 flex items-center gap-2">
                      <label className="text-[11px] text-gray-500">Qtd. {estorno ? '(estorno)' : ''}</label>
                      <Input value={s.qtd} onChange={e => setLinha(i.id, { qtd: e.target.value })} inputMode="decimal" className="h-8 text-sm w-28" />
                      <span className="text-[11px] text-gray-400">{i.unidade ?? ''}</span>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Observações</label>
            <textarea value={cab.observacoes} onChange={e => setCab(c => ({ ...c, observacoes: e.target.value }))} rows={2} className={inputCls} />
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

const inputCls = 'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
