'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ArrowLeft, Plus, Check, X, FileText, Trophy } from 'lucide-react'
import { brl, parseNum, qtd, fornecedorNome, PRIORIDADE, STATUS_COTACAO } from '@/lib/obras'
import { ReqStatus } from './suprimentos-tab'

type Req = {
  id: string; numero: number; titulo: string; status: string; prioridade: string
  prazo_desejado: string | null; solicitante: string | null; observacoes: string | null
}
type ReqItem = {
  id: string; budget_item_id: string; descricao: string | null; unidade: string | null; quantidade: number | null
}
type Supplier = { id: string; razao_social: string | null; fantasia: string | null }
type QuoteItem = {
  id: string; quote_id: string; request_item_id: string | null; budget_item_id: string
  descricao: string | null; marca: string | null; especificacao: string | null
  unidade: string | null; quantidade: number | null; preco_unitario: number | null; total: number | null
}
type Quote = {
  id: string; supplier_id: string; status: string; validade: string | null
  prazo_entrega_dias: number | null; condicoes_pagamento: string | null
  frete: number | null; desconto: number | null; itens_total: number | null; valor_final: number | null
  justificativa_escolha: string | null; decisao_comentario: string | null
  suppliers?: Supplier | null
  quote_items?: QuoteItem[]
}
type Leaf = { id: string; codigo: string | null; descricao: string; unidade: string | null }

export function RequisicaoDetail({
  projectId, requestId, canEdit, isAdmin, onBack, onGoPedidos,
}: {
  projectId: string; requestId: string; canEdit: boolean; isAdmin: boolean
  onBack: () => void; onGoPedidos: () => void
}) {
  const supabase = createClient()
  const [req, setReq] = useState<Req | null>(null)
  const [items, setItems] = useState<ReqItem[]>([])
  const [quotes, setQuotes] = useState<Quote[]>([])
  const [leaves, setLeaves] = useState<Leaf[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [loading, setLoading] = useState(true)
  const [erroTopo, setErroTopo] = useState('')

  const [addItem, setAddItem] = useState(false)
  const [novaCotacao, setNovaCotacao] = useState(false)
  const [decisao, setDecisao] = useState<{ quote: Quote; acao: 'escolher' | 'recusar'; isCheapest: boolean } | null>(null)

  const load = useCallback(async () => {
    const [r, it, qs, lv, sp] = await Promise.all([
      supabase.schema('obras').from('purchase_requests')
        .select('id, numero, titulo, status, prioridade, prazo_desejado, solicitante, observacoes')
        .eq('id', requestId).maybeSingle(),
      supabase.schema('obras').from('purchase_request_items')
        .select('id, budget_item_id, descricao, unidade, quantidade')
        .eq('request_id', requestId).order('created_at'),
      supabase.schema('obras').from('quotes')
        .select('id, supplier_id, status, validade, prazo_entrega_dias, condicoes_pagamento, frete, desconto, itens_total, valor_final, justificativa_escolha, decisao_comentario, suppliers(id, razao_social, fantasia), quote_items(id, quote_id, request_item_id, budget_item_id, descricao, marca, especificacao, unidade, quantidade, preco_unitario, total)')
        .eq('request_id', requestId).order('created_at'),
      supabase.schema('obras').from('v_budget_items')
        .select('id, codigo, descricao, unidade, tipo').eq('project_id', projectId).in('tipo', ['item', 'insumo']),
      supabase.schema('obras').from('suppliers').select('id, razao_social, fantasia').order('razao_social'),
    ])
    setReq((r.data as Req) ?? null)
    setItems((it.data as ReqItem[]) ?? [])
    setQuotes((qs.data as unknown as Quote[]) ?? [])
    setLeaves((lv.data as Leaf[]) ?? [])
    setSuppliers((sp.data as Supplier[]) ?? [])
    setLoading(false)
  }, [supabase, requestId, projectId])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- load assíncrono: setState ocorre após await
  useEffect(() => { load() }, [load])

  const ativas = useMemo(() => quotes.filter(q => q.status !== 'recusada'), [quotes])
  const cheapestId = useMemo(() => {
    let best: string | null = null; let min = Infinity
    for (const q of ativas) {
      const v = q.valor_final ?? Infinity
      if (v < min) { min = v; best = q.id }
    }
    return best
  }, [ativas])
  const escolhida = useMemo(() => quotes.find(q => q.status === 'escolhida') ?? null, [quotes])

  const podeEditar = canEdit && req && req.status !== 'fechada' && req.status !== 'cancelada'

  async function confirmarDecisao(justificativa: string, comentario: string) {
    if (!decisao) return
    setErroTopo('')
    const payload: Record<string, unknown> = decisao.acao === 'escolher'
      ? { status: 'escolhida', justificativa_escolha: justificativa.trim() || null, decisao_comentario: comentario.trim() || null }
      : { status: 'recusada', decisao_comentario: comentario.trim() || null }
    const { error } = await supabase.schema('obras').from('quotes').update(payload).eq('id', decisao.quote.id)
    if (error) { setErroTopo(error.message); return }
    setDecisao(null); load()
  }

  async function gerarPedido() {
    if (!escolhida) return
    setErroTopo('')
    const { data: ult } = await supabase.schema('obras').from('purchase_orders')
      .select('numero').eq('project_id', projectId).order('numero', { ascending: false }).limit(1).maybeSingle()
    const numero = ((ult as { numero: number } | null)?.numero ?? 0) + 1
    const { data: po, error } = await supabase.schema('obras').from('purchase_orders').insert({
      project_id: projectId, quote_id: escolhida.id, supplier_id: escolhida.supplier_id, numero,
      status: 'rascunho', condicoes_pagamento: escolhida.condicoes_pagamento ?? null,
      prazo_entrega: escolhida.prazo_entrega_dias ? `${escolhida.prazo_entrega_dias} dias` : null,
      frete: escolhida.frete ?? 0,
    }).select('id').single()
    if (error || !po) { setErroTopo(error?.message ?? 'Falha ao criar o pedido.'); return }
    const qItems = escolhida.quote_items ?? []
    if (qItems.length) {
      const { error: e2 } = await supabase.schema('obras').from('purchase_order_items').insert(
        qItems.map(qi => ({
          order_id: (po as { id: string }).id, project_id: projectId, budget_item_id: qi.budget_item_id,
          quote_item_id: qi.id, descricao: qi.descricao, unidade: qi.unidade,
          quantidade: qi.quantidade ?? 0, preco_unitario: qi.preco_unitario ?? 0,
        }))
      )
      if (e2) { setErroTopo(e2.message); return }
    }
    onGoPedidos()
  }

  if (loading) return <p className="text-sm text-gray-400 py-8 text-center">Carregando…</p>
  if (!req) return (
    <div className="space-y-3">
      <BackBtn onBack={onBack} />
      <p className="text-sm text-gray-400 py-8 text-center">Requisição não encontrada.</p>
    </div>
  )

  return (
    <div className="space-y-4">
      <BackBtn onBack={onBack} />

      <div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-gray-400">#{req.numero}</span>
          <h2 className="text-lg font-bold text-gray-900 break-words">{req.titulo}</h2>
        </div>
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500 items-center">
          <ReqStatus status={req.status} />
          <span>Prioridade: {PRIORIDADE[req.prioridade] ?? req.prioridade}</span>
          {req.prazo_desejado && <span>Prazo: {new Date(req.prazo_desejado + 'T00:00').toLocaleDateString('pt-BR')}</span>}
        </div>
        {req.observacoes && <p className="text-xs text-gray-500 mt-1.5">{req.observacoes}</p>}
      </div>

      {erroTopo && <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3 py-2">{erroTopo}</div>}

      {/* Itens da requisição */}
      <section className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <h3 className="text-sm font-semibold text-gray-800">Itens</h3>
          {podeEditar && (
            <Button size="sm" variant="outline" onClick={() => setAddItem(true)} className="gap-1.5 text-xs">
              <Plus size={14} /> Item
            </Button>
          )}
        </div>
        {items.length === 0 ? (
          <p className="text-sm text-gray-400 py-6 text-center">Nenhum item. Adicione o que precisa cotar.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {items.map(i => (
              <div key={i.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <span className="text-sm text-gray-800 break-words min-w-0">{i.descricao ?? '—'}</span>
                <span className="text-xs text-gray-500 shrink-0">{qtd(i.quantidade)} {i.unidade ?? ''}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Cotações + comparativo */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-800">Cotações</h3>
          {podeEditar && items.length > 0 && (
            <Button size="sm" onClick={() => setNovaCotacao(true)} className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 text-xs">
              <Plus size={14} /> Nova cotação
            </Button>
          )}
        </div>

        {quotes.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
            <p className="text-sm text-gray-400 py-6 text-center">
              {items.length === 0 ? 'Adicione itens antes de cotar.' : 'Nenhuma cotação ainda.'}
            </p>
          </div>
        ) : (
          <Comparativo quotes={quotes} items={items} cheapestId={cheapestId} escolhida={escolhida}
            isAdmin={isAdmin} podeEditar={!!podeEditar}
            onDecidir={(q, acao) => setDecisao({ quote: q, acao, isCheapest: q.id === cheapestId })} />
        )}
      </section>

      {/* Gerar pedido */}
      {escolhida && podeEditar && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <Trophy size={18} className="text-amber-600 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-amber-800">Cotação escolhida: {fornecedorNome(escolhida.suppliers)}</p>
              <p className="text-xs text-amber-700">Valor final {brl(escolhida.valor_final)} · gere o pedido com estes itens e preços.</p>
            </div>
          </div>
          <Button onClick={gerarPedido} className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 text-xs shrink-0">
            <FileText size={14} /> Gerar pedido
          </Button>
        </div>
      )}

      {addItem && (
        <AddReqItemDialog projectId={projectId} requestId={requestId} leaves={leaves}
          onClose={() => setAddItem(false)} onSaved={() => { setAddItem(false); load() }} />
      )}
      {novaCotacao && (
        <NovaCotacaoDialog projectId={projectId} requestId={requestId} items={items} suppliers={suppliers}
          onClose={() => setNovaCotacao(false)} onSaved={() => { setNovaCotacao(false); load() }} onReloadSuppliers={load} />
      )}
      {decisao && (
        <DecisaoDialog decisao={decisao} onClose={() => setDecisao(null)} onConfirm={confirmarDecisao} />
      )}
    </div>
  )
}

function BackBtn({ onBack }: { onBack: () => void }) {
  return (
    <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700">
      <ArrowLeft size={15} /> Requisições
    </button>
  )
}

function Comparativo({
  quotes, items, cheapestId, escolhida, isAdmin, podeEditar, onDecidir,
}: {
  quotes: Quote[]; items: ReqItem[]; cheapestId: string | null; escolhida: Quote | null
  isAdmin: boolean; podeEditar: boolean; onDecidir: (q: Quote, acao: 'escolher' | 'recusar') => void
}) {
  // Preço por (quote, request_item)
  function qi(q: Quote, reqItemId: string): QuoteItem | undefined {
    return (q.quote_items ?? []).find(x => x.request_item_id === reqItemId)
  }
  const decidido = !!escolhida

  return (
    <>
      {/* CELULAR: cartões empilhados, um por fornecedor — sem rolagem horizontal */}
      <div className="md:hidden space-y-3">
        {quotes.map(q => {
          const best = q.id === cheapestId
          const chosen = q.status === 'escolhida'
          const refused = q.status === 'recusada'
          return (
            <div key={q.id} className={`rounded-xl border shadow-sm overflow-hidden ${best ? 'border-green-300' : 'border-gray-200'} ${refused ? 'opacity-60' : ''}`}>
              {/* Topo: fornecedor + valor final em destaque */}
              <div className={`px-4 py-3 ${best ? 'bg-green-50' : 'bg-white'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900 break-words">{fornecedorNome(q.suppliers)}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {best && <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-green-700 bg-green-100 rounded px-1.5 py-0.5"><Trophy size={10} /> Menor valor</span>}
                      <span className={`inline-flex text-[10px] rounded px-1.5 py-0.5 ${chosen ? 'bg-amber-100 text-amber-700' : refused ? 'bg-gray-100 text-gray-500' : 'bg-blue-50 text-blue-700'}`}>
                        {STATUS_COTACAO[q.status] ?? q.status}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[10px] text-gray-400 leading-none">Valor final</p>
                    <p className={`text-base font-bold mt-0.5 ${best ? 'text-green-800' : 'text-gray-900'}`}>{brl(q.valor_final)}</p>
                  </div>
                </div>
              </div>

              {/* Uma informação por linha */}
              <dl className="px-4 border-t border-gray-100 bg-white divide-y divide-gray-50">
                <LinhaCard label="Subtotal itens" valor={brl(q.itens_total)} />
                <LinhaCard label="Frete" valor={brl(q.frete)} />
                <LinhaCard label="Desconto" valor={q.desconto ? `− ${brl(q.desconto)}` : brl(0)} />
                <LinhaCard label="Prazo entrega" valor={q.prazo_entrega_dias ? `${q.prazo_entrega_dias} dias` : '—'} />
                <LinhaCard label="Pagamento" valor={q.condicoes_pagamento || '—'} />
                <LinhaCard label="Validade" valor={q.validade ? new Date(q.validade + 'T00:00').toLocaleDateString('pt-BR') : '—'} />
              </dl>

              {/* Itens: descrição, marca, especificação e preço — um por linha */}
              <div className="px-4 py-2.5 border-t border-gray-100 bg-white space-y-2">
                <p className="text-[11px] font-medium text-gray-500">Itens</p>
                {items.map(it => {
                  const x = qi(q, it.id)
                  return (
                    <div key={it.id} className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-gray-800 break-words">{it.descricao ?? '—'}</p>
                        {x?.marca && <p className="text-[10px] text-gray-500">Marca: {x.marca}</p>}
                        {x?.especificacao && <p className="text-[10px] text-gray-400 break-words">{x.especificacao}</p>}
                      </div>
                      <span className="text-xs font-medium text-gray-900 shrink-0">{x ? brl(x.preco_unitario) : '—'}</span>
                    </div>
                  )
                })}
              </div>

              {/* Justificativa/comentário da escolhida */}
              {chosen && (q.justificativa_escolha || q.decisao_comentario) && (
                <div className="px-4 py-2 border-t border-amber-100 bg-amber-50/60 text-[11px] text-amber-800">
                  {q.justificativa_escolha && <div><b>Justificativa:</b> {q.justificativa_escolha}</div>}
                  {q.decisao_comentario && <div><b>Comentário:</b> {q.decisao_comentario}</div>}
                </div>
              )}

              {/* Rodapé: Escolher/Recusar — só administrador/diretor, enquanto nenhuma escolhida */}
              {isAdmin && podeEditar && !decidido && (
                <div className="px-4 py-2.5 border-t border-gray-100 bg-white flex gap-2">
                  <button onClick={() => onDecidir(q, 'escolher')}
                    className="flex-1 inline-flex items-center justify-center gap-1 text-xs font-medium rounded-md px-2 py-1.5 bg-amber-600 text-white hover:bg-amber-700">
                    <Check size={13} /> Escolher
                  </button>
                  <button onClick={() => onDecidir(q, 'recusar')}
                    className="flex-1 inline-flex items-center justify-center gap-1 text-xs font-medium rounded-md px-2 py-1.5 border border-gray-200 text-gray-600 hover:bg-gray-50">
                    <X size={13} /> Recusar
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* COMPUTADOR: tabela comparativa, sem rolagem horizontal */}
      <div className="hidden md:block bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <table className="w-full text-xs border-collapse table-fixed">
          <thead>
            <tr className="border-b border-gray-100">
              <th className="text-left font-medium text-gray-400 px-3 py-2 align-bottom">Fornecedor</th>
              {quotes.map(q => {
                const best = q.id === cheapestId
                const chosen = q.status === 'escolhida'
                const refused = q.status === 'recusada'
                return (
                  <th key={q.id} className={`px-3 py-2 align-bottom ${best ? 'bg-green-50' : ''} ${refused ? 'opacity-50' : ''}`}>
                    <div className="font-semibold text-gray-900 break-words">{fornecedorNome(q.suppliers)}</div>
                    <div className="mt-0.5 flex flex-wrap gap-1 justify-start">
                      {best && <span className="inline-flex items-center gap-0.5 text-[10px] text-green-700 bg-green-100 rounded px-1.5 py-0.5"><Trophy size={10} /> Menor valor</span>}
                      <span className={`inline-flex text-[10px] rounded px-1.5 py-0.5 ${chosen ? 'bg-amber-100 text-amber-700' : refused ? 'bg-gray-100 text-gray-500' : 'bg-blue-50 text-blue-700'}`}>
                        {STATUS_COTACAO[q.status] ?? q.status}
                      </span>
                    </div>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody className="text-gray-700">
            {/* Linha por item: preço unit + marca/especificação */}
            {items.map(it => (
              <tr key={it.id} className="border-b border-gray-50">
                <td className="px-3 py-2 text-gray-500 align-top">
                  <div className="break-words">{it.descricao ?? '—'}</div>
                  <div className="text-[10px] text-gray-400">{qtd(it.quantidade)} {it.unidade ?? ''}</div>
                </td>
                {quotes.map(q => {
                  const x = qi(q, it.id)
                  return (
                    <td key={q.id} className={`px-3 py-2 align-top ${q.id === cheapestId ? 'bg-green-50/50' : ''}`}>
                      {x ? (
                        <>
                          <div className="font-medium text-gray-900">{brl(x.preco_unitario)}</div>
                          {x.marca && <div className="text-[10px] text-gray-500">Marca: {x.marca}</div>}
                          {x.especificacao && <div className="text-[10px] text-gray-400 break-words">{x.especificacao}</div>}
                        </>
                      ) : <span className="text-gray-300">—</span>}
                    </td>
                  )
                })}
              </tr>
            ))}
            <LinhaResumo label="Subtotal itens" quotes={quotes} cheapestId={cheapestId} get={q => brl(q.itens_total)} />
            <LinhaResumo label="Frete" quotes={quotes} cheapestId={cheapestId} get={q => brl(q.frete)} />
            <LinhaResumo label="Desconto" quotes={quotes} cheapestId={cheapestId} get={q => q.desconto ? `− ${brl(q.desconto)}` : brl(0)} />
            <LinhaResumo label="Prazo entrega" quotes={quotes} cheapestId={cheapestId} get={q => q.prazo_entrega_dias ? `${q.prazo_entrega_dias} dias` : '—'} />
            <LinhaResumo label="Pagamento" quotes={quotes} cheapestId={cheapestId} get={q => q.condicoes_pagamento || '—'} />
            <LinhaResumo label="Validade" quotes={quotes} cheapestId={cheapestId} get={q => q.validade ? new Date(q.validade + 'T00:00').toLocaleDateString('pt-BR') : '—'} />
            <tr className="border-t border-gray-200 bg-gray-50/60">
              <td className="px-3 py-2.5 font-semibold text-gray-700">Valor final</td>
              {quotes.map(q => (
                <td key={q.id} className={`px-3 py-2.5 font-bold ${q.id === cheapestId ? 'bg-green-100 text-green-800' : 'text-gray-900'} ${q.status === 'recusada' ? 'opacity-50' : ''}`}>
                  {brl(q.valor_final)}
                </td>
              ))}
            </tr>
            {/* Ações — só administrador/diretor, enquanto nenhuma escolhida */}
            {isAdmin && podeEditar && !decidido && (
              <tr>
                <td className="px-3 py-2" />
                {quotes.map(q => (
                  <td key={q.id} className="px-3 py-2">
                    <div className="flex flex-col gap-1">
                      <button onClick={() => onDecidir(q, 'escolher')}
                        className="inline-flex items-center justify-center gap-1 text-[11px] font-medium rounded-md px-2 py-1 bg-amber-600 text-white hover:bg-amber-700">
                        <Check size={12} /> Escolher
                      </button>
                      <button onClick={() => onDecidir(q, 'recusar')}
                        className="inline-flex items-center justify-center gap-1 text-[11px] font-medium rounded-md px-2 py-1 border border-gray-200 text-gray-600 hover:bg-gray-50">
                        <X size={12} /> Recusar
                      </button>
                    </div>
                  </td>
                ))}
              </tr>
            )}
            {/* Justificativa/comentário da escolhida */}
            {escolhida && (escolhida.justificativa_escolha || escolhida.decisao_comentario) && (
              <tr>
                <td colSpan={quotes.length + 1} className="px-3 py-2 bg-amber-50/60 text-[11px] text-amber-800">
                  {escolhida.justificativa_escolha && <div><b>Justificativa:</b> {escolhida.justificativa_escolha}</div>}
                  {escolhida.decisao_comentario && <div><b>Comentário:</b> {escolhida.decisao_comentario}</div>}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}

function LinhaCard({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="text-xs font-medium text-gray-800 text-right break-words">{valor}</dd>
    </div>
  )
}

function LinhaResumo({ label, quotes, cheapestId, get }: {
  label: string; quotes: Quote[]; cheapestId: string | null; get: (q: Quote) => string
}) {
  return (
    <tr className="border-b border-gray-50">
      <td className="px-3 py-2 sticky left-0 bg-white text-gray-500">{label}</td>
      {quotes.map(q => (
        <td key={q.id} className={`px-3 py-2 ${q.id === cheapestId ? 'bg-green-50/50' : ''} ${q.status === 'recusada' ? 'opacity-50' : ''}`}>
          {get(q)}
        </td>
      ))}
    </tr>
  )
}

// ---- Dialogs ---------------------------------------------------------------

function AddReqItemDialog({ projectId, requestId, leaves, onClose, onSaved }: {
  projectId: string; requestId: string; leaves: Leaf[]; onClose: () => void; onSaved: () => void
}) {
  const supabase = createClient()
  const [budgetItemId, setBudgetItemId] = useState('')
  const [quantidade, setQuantidade] = useState('')
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')

  async function salvar() {
    const leaf = leaves.find(l => l.id === budgetItemId)
    if (!leaf) { setErro('Escolha um item do orçamento.'); return }
    setSaving(true); setErro('')
    const { error } = await supabase.schema('obras').from('purchase_request_items').insert({
      request_id: requestId, project_id: projectId, budget_item_id: leaf.id,
      descricao: (leaf.codigo ? `${leaf.codigo} — ` : '') + leaf.descricao,
      unidade: leaf.unidade, quantidade: parseNum(quantidade),
    })
    if (error) { setErro(error.message); setSaving(false); return }
    setSaving(false); onSaved()
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Adicionar item</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-2">
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Item do orçamento *</label>
            <select value={budgetItemId} onChange={e => setBudgetItemId(e.target.value)} className={inputCls}>
              <option value="">Selecione…</option>
              {leaves.map(l => <option key={l.id} value={l.id}>{(l.codigo ? `${l.codigo} — ` : '') + l.descricao}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Quantidade</label>
            <Input value={quantidade} onChange={e => setQuantidade(e.target.value)} inputMode="decimal" placeholder="0" />
          </div>
          {erro && <p className="text-red-500 text-xs">{erro}</p>}
          <div className="flex gap-2 pt-1">
            <Button variant="outline" className="flex-1" onClick={onClose}>Cancelar</Button>
            <Button className="flex-1 bg-amber-600 hover:bg-amber-700 text-white" onClick={salvar} disabled={saving}>
              {saving ? 'Salvando…' : 'Adicionar'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function NovaCotacaoDialog({ projectId, requestId, items, suppliers, onClose, onSaved, onReloadSuppliers }: {
  projectId: string; requestId: string; items: ReqItem[]; suppliers: Supplier[]
  onClose: () => void; onSaved: () => void; onReloadSuppliers: () => void
}) {
  const supabase = createClient()
  const [supplierId, setSupplierId] = useState('')
  const [novoForn, setNovoForn] = useState(false)
  const [nomeForn, setNomeForn] = useState('')
  const [cab, setCab] = useState({ frete: '', desconto: '', prazo_entrega_dias: '', condicoes_pagamento: '', validade: '' })
  const [precos, setPrecos] = useState<Record<string, { preco: string; marca: string; especificacao: string; quantidade: string }>>(
    () => Object.fromEntries(items.map(i => [i.id, { preco: '', marca: '', especificacao: '', quantidade: i.quantidade != null ? String(i.quantidade).replace('.', ',') : '' }]))
  )
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')

  function setItem(id: string, k: string, v: string) {
    setPrecos(p => ({ ...p, [id]: { ...p[id], [k]: v } }))
  }

  async function salvar() {
    setSaving(true); setErro('')
    let sid = supplierId
    if (novoForn) {
      if (!nomeForn.trim()) { setErro('Informe o nome do fornecedor.'); setSaving(false); return }
      const { data: ns, error: es } = await supabase.schema('obras').from('suppliers')
        .insert({ razao_social: nomeForn.trim(), fantasia: nomeForn.trim() }).select('id').single()
      if (es || !ns) { setErro(es?.message ?? 'Falha ao criar fornecedor.'); setSaving(false); return }
      sid = (ns as { id: string }).id
      onReloadSuppliers()
    }
    if (!sid) { setErro('Escolha um fornecedor.'); setSaving(false); return }

    const { data: q, error } = await supabase.schema('obras').from('quotes').insert({
      project_id: projectId, request_id: requestId, supplier_id: sid, status: 'pendente',
      frete: parseNum(cab.frete), desconto: parseNum(cab.desconto),
      prazo_entrega_dias: cab.prazo_entrega_dias ? Math.trunc(parseNum(cab.prazo_entrega_dias)) : null,
      condicoes_pagamento: cab.condicoes_pagamento.trim() || null, validade: cab.validade || null,
    }).select('id').single()
    if (error || !q) { setErro(error?.message ?? 'Falha ao criar cotação.'); setSaving(false); return }

    const linhas = items.map(it => {
      const p = precos[it.id]
      return {
        quote_id: (q as { id: string }).id, request_item_id: it.id, project_id: projectId,
        budget_item_id: it.budget_item_id, descricao: it.descricao, unidade: it.unidade,
        quantidade: parseNum(p.quantidade), preco_unitario: parseNum(p.preco),
        marca: p.marca.trim() || null, especificacao: p.especificacao.trim() || null,
      }
    })
    const { error: e2 } = await supabase.schema('obras').from('quote_items').insert(linhas)
    if (e2) { setErro(e2.message); setSaving(false); return }
    setSaving(false); onSaved()
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-lg max-h-[88vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Nova cotação</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-2">
          {/* Fornecedor */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-gray-600">Fornecedor *</label>
              <button onClick={() => setNovoForn(v => !v)} className="text-[11px] text-amber-700 hover:underline">
                {novoForn ? 'Escolher existente' : '+ Novo fornecedor'}
              </button>
            </div>
            {novoForn ? (
              <Input value={nomeForn} onChange={e => setNomeForn(e.target.value)} placeholder="Nome do fornecedor" />
            ) : (
              <select value={supplierId} onChange={e => setSupplierId(e.target.value)} className={inputCls}>
                <option value="">Selecione…</option>
                {suppliers.map(s => <option key={s.id} value={s.id}>{fornecedorNome(s)}</option>)}
              </select>
            )}
          </div>

          {/* Itens cotados */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-gray-600">Preços por item</p>
            {items.map(it => {
              const p = precos[it.id]
              return (
                <div key={it.id} className="border border-gray-150 rounded-lg p-2.5 space-y-2 bg-gray-50/40">
                  <p className="text-xs font-medium text-gray-700 break-words">{it.descricao ?? '—'}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <LabeledInput label="Quantidade" value={p.quantidade} onChange={v => setItem(it.id, 'quantidade', v)} decimal />
                    <LabeledInput label="Preço unit." value={p.preco} onChange={v => setItem(it.id, 'preco', v)} decimal />
                    <LabeledInput label="Marca" value={p.marca} onChange={v => setItem(it.id, 'marca', v)} />
                    <LabeledInput label="Especificação" value={p.especificacao} onChange={v => setItem(it.id, 'especificacao', v)} />
                  </div>
                </div>
              )
            })}
          </div>

          {/* Cabeçalho comercial */}
          <div className="grid grid-cols-2 gap-2">
            <LabeledInput label="Frete" value={cab.frete} onChange={v => setCab(c => ({ ...c, frete: v }))} decimal />
            <LabeledInput label="Desconto" value={cab.desconto} onChange={v => setCab(c => ({ ...c, desconto: v }))} decimal />
            <LabeledInput label="Prazo (dias)" value={cab.prazo_entrega_dias} onChange={v => setCab(c => ({ ...c, prazo_entrega_dias: v }))} decimal />
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Validade</label>
              <Input type="date" value={cab.validade} onChange={e => setCab(c => ({ ...c, validade: e.target.value }))} />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Condição de pagamento</label>
            <Input value={cab.condicoes_pagamento} onChange={e => setCab(c => ({ ...c, condicoes_pagamento: e.target.value }))} placeholder="Ex.: 30/60 dias" />
          </div>

          {erro && <p className="text-red-500 text-xs">{erro}</p>}
          <div className="flex gap-2 pt-1">
            <Button variant="outline" className="flex-1" onClick={onClose}>Cancelar</Button>
            <Button className="flex-1 bg-amber-600 hover:bg-amber-700 text-white" onClick={salvar} disabled={saving}>
              {saving ? 'Salvando…' : 'Salvar cotação'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function DecisaoDialog({ decisao, onClose, onConfirm }: {
  decisao: { quote: Quote; acao: 'escolher' | 'recusar'; isCheapest: boolean }
  onClose: () => void; onConfirm: (justificativa: string, comentario: string) => void
}) {
  const [justificativa, setJustificativa] = useState('')
  const [comentario, setComentario] = useState('')
  const [erro, setErro] = useState('')
  const escolher = decisao.acao === 'escolher'
  const exigeJustificativa = escolher && !decisao.isCheapest

  function confirmar() {
    if (exigeJustificativa && !justificativa.trim()) {
      setErro('Esta não é a cotação mais barata — explique o porquê da escolha.'); return
    }
    onConfirm(justificativa, comentario)
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{escolher ? 'Escolher cotação' : 'Recusar cotação'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 pt-2">
          <p className="text-sm text-gray-600">
            {escolher ? 'Escolher' : 'Recusar'} a cotação de <b>{fornecedorNome(decisao.quote.suppliers)}</b> — {brl(decisao.quote.valor_final)}.
          </p>
          {exigeJustificativa && (
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Justificativa (não é a mais barata) *</label>
              <textarea value={justificativa} onChange={e => setJustificativa(e.target.value)} rows={2} className={inputCls}
                placeholder="Ex.: menor prazo, marca especificada em projeto…" />
            </div>
          )}
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Comentário</label>
            <textarea value={comentario} onChange={e => setComentario(e.target.value)} rows={2} className={inputCls} />
          </div>
          {erro && <p className="text-red-500 text-xs">{erro}</p>}
          <div className="flex gap-2 pt-1">
            <Button variant="outline" className="flex-1" onClick={onClose}>Cancelar</Button>
            <Button className={`flex-1 text-white ${escolher ? 'bg-amber-600 hover:bg-amber-700' : 'bg-gray-700 hover:bg-gray-800'}`} onClick={confirmar}>
              {escolher ? 'Confirmar escolha' : 'Confirmar recusa'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function LabeledInput({ label, value, onChange, decimal }: {
  label: string; value: string; onChange: (v: string) => void; decimal?: boolean
}) {
  return (
    <div>
      <label className="text-[11px] font-medium text-gray-500 block mb-1">{label}</label>
      <Input value={value} onChange={e => onChange(e.target.value)} inputMode={decimal ? 'decimal' : undefined} className="h-8 text-sm" />
    </div>
  )
}

const inputCls = 'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
