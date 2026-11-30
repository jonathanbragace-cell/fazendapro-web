'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ArrowLeft, Plus, Trash2, Check, X, ClipboardCheck, Undo2 } from 'lucide-react'
import { brl, qtd, parseNum, STATUS_MEDICAO } from '@/lib/obras'

type Measurement = {
  id: string; numero: number; contract_id: string; periodo_inicio: string | null; periodo_fim: string | null
  status: string; valor_bruto: number | null; desconto: number | null; retencao: number | null
  valor_liquido: number | null; conferencia_comentario: string | null; decisao_comentario: string | null
  observacoes: string | null
}
type MeasurementItem = {
  id: string; contract_item_id: string; descricao: string; unidade: string | null
  quantidade_contratada: number | null; quantidade_executada: number | null
  preco_unitario: number | null; total: number | null
}
type ContractItem = {
  id: string; descricao: string; unidade: string | null; quantidade: number | null; preco_unitario: number | null
}

function MedicaoStatus({ status }: { status: string }) {
  const map: Record<string, string> = {
    rascunho: 'text-gray-600 bg-gray-50 border-gray-200',
    conferida: 'text-amber-700 bg-amber-50 border-amber-200',
    aprovada: 'text-green-700 bg-green-50 border-green-200',
    recusada: 'text-red-600 bg-red-50 border-red-200',
  }
  return (
    <span className={`inline-flex items-center text-[11px] font-medium rounded-full px-2 py-0.5 border ${map[status] ?? map.rascunho}`}>
      {STATUS_MEDICAO[status] ?? status}
    </span>
  )
}

export function MedicaoDetail({ projectId, contractId, measurementId, contractStatus, retencaoPercent, canEdit, isAdmin, onBack }: {
  projectId: string; contractId: string; measurementId: string; contractStatus: string
  retencaoPercent: number; canEdit: boolean; isAdmin: boolean; onBack: () => void
}) {
  const supabase = createClient()
  const [med, setMed] = useState<Measurement | null>(null)
  const [items, setItems] = useState<MeasurementItem[]>([])
  const [contractItems, setContractItems] = useState<ContractItem[]>([])
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [addItem, setAddItem] = useState(false)
  const [editItem, setEditItem] = useState<MeasurementItem | null>(null)
  const [decisao, setDecisao] = useState<null | { aprovar: boolean }>(null)
  const [conferir, setConferir] = useState(false)

  const load = useCallback(async () => {
    const [m, it, ci] = await Promise.all([
      supabase.schema('obras').from('measurements')
        .select('id, numero, contract_id, periodo_inicio, periodo_fim, status, valor_bruto, desconto, retencao, valor_liquido, conferencia_comentario, decisao_comentario, observacoes')
        .eq('id', measurementId).maybeSingle(),
      supabase.schema('obras').from('measurement_items')
        .select('id, contract_item_id, descricao, unidade, quantidade_contratada, quantidade_executada, preco_unitario, total')
        .eq('measurement_id', measurementId).order('created_at'),
      supabase.schema('obras').from('contract_items')
        .select('id, descricao, unidade, quantidade, preco_unitario')
        .eq('contract_id', contractId).order('created_at'),
    ])
    setMed((m.data as Measurement) ?? null)
    setItems((it.data as MeasurementItem[]) ?? [])
    setContractItems((ci.data as ContractItem[]) ?? [])
    setLoading(false)
  }, [supabase, measurementId, contractId])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- load assíncrono: setState ocorre após await
  useEffect(() => { load() }, [load])

  async function removerItem(id: string) {
    setErro('')
    const { error } = await supabase.schema('obras').from('measurement_items').delete().eq('id', id)
    if (error) { setErro(error.message); return }
    load()
  }

  async function mudarStatus(novo: string, comentario: string) {
    setErro('')
    const patch: Record<string, string | null> = { status: novo }
    if (novo === 'conferida') patch.conferencia_comentario = comentario.trim() || null
    if (novo === 'aprovada' || novo === 'recusada') patch.decisao_comentario = comentario.trim() || null
    const { error } = await supabase.schema('obras').from('measurements').update(patch).eq('id', measurementId)
    if (error) { setErro(error.message); return false }
    setConferir(false); setDecisao(null); load(); return true
  }

  if (loading) return <p className="text-sm text-gray-400 py-8 text-center">Carregando…</p>
  if (!med) return (
    <div className="space-y-3">
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700"><ArrowLeft size={15} /> Contrato</button>
      <p className="text-sm text-gray-400 py-8 text-center">Medição não encontrada.</p>
    </div>
  )

  const st = med.status
  const rascunho = st === 'rascunho'
  const contratoAbreMedicao = contractStatus === 'ativo' || contractStatus === 'suspenso'

  const linhas = [
    { label: 'Valor bruto', valor: med.valor_bruto },
    { label: 'Desconto', valor: -(med.desconto ?? 0) },
    { label: `Retenção (${qtd(retencaoPercent)}%)`, valor: -(med.retencao ?? 0) },
    { label: 'Valor líquido', valor: med.valor_liquido, forte: true },
  ]

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700"><ArrowLeft size={15} /> Contrato</button>

      <div className="min-w-0">
        <h2 className="text-lg font-bold text-gray-900">Medição #{med.numero}</h2>
        <p className="text-sm text-gray-500">
          {med.periodo_inicio ? new Date(med.periodo_inicio + 'T00:00').toLocaleDateString('pt-BR') : '—'}
          {med.periodo_fim ? ` a ${new Date(med.periodo_fim + 'T00:00').toLocaleDateString('pt-BR')}` : ''}
        </p>
        <div className="mt-1"><MedicaoStatus status={st} /></div>
      </div>

      {st === 'aprovada' && med.decisao_comentario && (
        <div className="bg-green-50 border border-green-200 text-green-700 text-xs rounded-lg px-3 py-2 break-words"><b>Aprovada:</b> {med.decisao_comentario}</div>
      )}
      {st === 'recusada' && med.decisao_comentario && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3 py-2 break-words"><b>Recusada:</b> {med.decisao_comentario}</div>
      )}
      {erro && <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3 py-2 break-words">{erro}</div>}

      {/* Valores (calculados no banco — somente leitura) */}
      <section className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100">
          <h3 className="text-sm font-semibold text-gray-800">Valores da medição</h3>
        </div>
        <div className="divide-y divide-gray-100">
          {linhas.map(l => (
            <div key={l.label} className="px-4 py-2.5 flex items-center justify-between gap-3">
              <span className={`text-sm ${l.forte ? 'font-semibold text-gray-800' : 'text-gray-500'}`}>{l.label}</span>
              <span className={`text-sm shrink-0 ${l.forte ? 'font-bold text-gray-900' : 'text-gray-700'}`}>{brl(l.valor)}</span>
            </div>
          ))}
        </div>
        <div className="px-4 py-2 border-t border-gray-100 bg-gray-50/50">
          <p className="text-[11px] text-gray-400">Retenção e líquido são calculados pelo contrato. Só exibidos.</p>
        </div>
      </section>

      {/* Itens medidos */}
      <section className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-gray-800">Itens medidos</h3>
          {rascunho && canEdit && (
            <Button size="sm" variant="outline" onClick={() => setAddItem(true)} className="gap-1 text-xs border-amber-200 text-amber-700 hover:bg-amber-50">
              <Plus size={13} /> Item
            </Button>
          )}
        </div>
        {items.length === 0 ? (
          <p className="text-sm text-gray-400 py-6 text-center">Nenhum item medido.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {items.map(i => {
              const estorno = (i.quantidade_executada ?? 0) < 0
              const editavel = rascunho && canEdit
              const corpo = (
                <>
                  <p className="text-sm text-gray-800 break-words">{i.descricao}</p>
                  <p className="text-xs text-gray-500">
                    <span className={estorno ? 'text-red-600' : ''}>{estorno ? 'estorno ' : ''}{qtd(i.quantidade_executada)}</span>
                    {' / '}{qtd(i.quantidade_contratada)} {i.unidade ?? ''} × {brl(i.preco_unitario)}
                  </p>
                </>
              )
              return (
                <div key={i.id} className="px-4 py-2.5 flex items-start justify-between gap-3">
                  {editavel ? (
                    <button onClick={() => setEditItem(i)} className="min-w-0 text-left">
                      {corpo}
                      <p className="text-[11px] text-amber-700 mt-0.5">Toque para editar</p>
                    </button>
                  ) : (
                    <div className="min-w-0">{corpo}</div>
                  )}
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-sm font-medium ${estorno ? 'text-red-600' : 'text-gray-700'}`}>{brl(i.total)}</span>
                    {editavel && (
                      <button onClick={() => removerItem(i.id)} className="text-gray-300 hover:text-red-500" aria-label="Remover item">
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Ações */}
      <div className="flex flex-wrap gap-2">
        {rascunho && canEdit && (
          <Button size="sm" onClick={() => setConferir(true)} disabled={items.length === 0}
            className="gap-1.5 text-xs bg-amber-600 hover:bg-amber-700 text-white">
            <ClipboardCheck size={14} /> Conferir
          </Button>
        )}
        {st === 'conferida' && isAdmin && (
          <>
            <Button size="sm" onClick={() => setDecisao({ aprovar: true })} disabled={!contratoAbreMedicao}
              className="gap-1.5 text-xs bg-green-600 hover:bg-green-700 text-white">
              <Check size={14} /> Aprovar
            </Button>
            <Button size="sm" variant="outline" onClick={() => setDecisao({ aprovar: false })}
              className="gap-1.5 text-xs text-red-600 border-red-200 hover:bg-red-50">
              <X size={14} /> Recusar
            </Button>
          </>
        )}
        {(st === 'conferida' || st === 'recusada') && canEdit && (
          <Button size="sm" variant="outline" onClick={() => mudarStatus('rascunho', '')}
            className="gap-1.5 text-xs text-gray-600 border-gray-200 hover:bg-gray-50">
            <Undo2 size={14} /> Voltar para rascunho
          </Button>
        )}
      </div>
      {st === 'conferida' && isAdmin && !contratoAbreMedicao && (
        <p className="text-[11px] text-amber-700">Só é possível aprovar com o contrato ativo ou suspenso.</p>
      )}

      {addItem && <MedicaoItemDialog projectId={projectId} measurementId={measurementId} contractItems={contractItems}
        jaEscolhidos={items.map(i => i.contract_item_id)}
        onClose={() => setAddItem(false)} onSaved={() => { setAddItem(false); load() }} />}
      {editItem && <MedicaoItemDialog projectId={projectId} measurementId={measurementId} contractItems={contractItems}
        jaEscolhidos={items.filter(i => i.id !== editItem.id).map(i => i.contract_item_id)} item={editItem}
        onClose={() => setEditItem(null)} onSaved={() => { setEditItem(null); load() }} />}
      {conferir && <ComentarioDialog titulo="Conferir medição"
        texto="Confira os itens medidos. Você pode deixar um comentário (opcional)."
        placeholder="Comentário da conferência (opcional)" exige={false} cls="bg-amber-600 hover:bg-amber-700"
        onClose={() => setConferir(false)} onConfirm={(c) => mudarStatus('conferida', c)} />}
      {decisao && <ComentarioDialog titulo={decisao.aprovar ? 'Aprovar medição' : 'Recusar medição'}
        texto="A decisão exige um comentário e fica registrada. Medição aprovada é imutável."
        placeholder="Comentário da decisão" exige
        cls={decisao.aprovar ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'}
        onClose={() => setDecisao(null)} onConfirm={(c) => mudarStatus(decisao.aprovar ? 'aprovada' : 'recusada', c)} />}
    </div>
  )
}

function MedicaoItemDialog({ projectId, measurementId, contractItems, jaEscolhidos, item, onClose, onSaved }: {
  projectId: string; measurementId: string; contractItems: ContractItem[]; jaEscolhidos: string[]
  item?: MeasurementItem; onClose: () => void; onSaved: () => void
}) {
  const supabase = createClient()
  const num = (n: number | null | undefined) => (n != null ? String(Math.abs(n)).replace('.', ',') : '')
  const [contractItemId, setContractItemId] = useState(item?.contract_item_id ?? '')
  const [quantidade, setQuantidade] = useState(num(item?.quantidade_executada))
  const [estorno, setEstorno] = useState((item?.quantidade_executada ?? 0) < 0)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')

  const sel = contractItems.find(c => c.id === contractItemId)
  const disponiveis = contractItems.filter(c => !jaEscolhidos.includes(c.id))

  async function salvar() {
    if (!sel) { setErro('Escolha o item do contrato.'); return }
    const q = parseNum(quantidade)
    if (q === 0) { setErro('A quantidade executada não pode ser zero.'); return }
    setSaving(true); setErro('')
    // preço, quantidade contratada e item do orçamento vêm do contrato (trigger no banco).
    const dados = {
      contract_item_id: sel.id, descricao: sel.descricao, unidade: sel.unidade,
      quantidade_executada: estorno ? -Math.abs(q) : q,
    }
    const { error } = item
      ? await supabase.schema('obras').from('measurement_items').update(dados).eq('id', item.id)
      : await supabase.schema('obras').from('measurement_items').insert({ measurement_id: measurementId, project_id: projectId, ...dados })
    if (error) { setErro(error.message); setSaving(false); return }
    setSaving(false); onSaved()
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{item ? 'Editar item medido' : 'Adicionar item medido'}</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-2">
          <label className="flex items-start gap-2 text-xs text-gray-600 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">
            <input type="checkbox" checked={estorno} onChange={e => setEstorno(e.target.checked)} className="mt-0.5 rounded" />
            <span>Lançar como <b>estorno</b> (correção): a quantidade entra negativa.</span>
          </label>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Item do contrato *</label>
            <select value={contractItemId} onChange={e => setContractItemId(e.target.value)} className={inputCls}>
              <option value="">Selecione…</option>
              {disponiveis.map(c => <option key={c.id} value={c.id}>{c.descricao}</option>)}
            </select>
            {disponiveis.length === 0 && <p className="text-[11px] text-gray-400 mt-1">Todos os itens do contrato já foram medidos nesta medição.</p>}
          </div>
          {sel && (
            <div className="text-xs text-gray-500 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 space-y-0.5">
              <div className="flex justify-between gap-2"><span>Contratado</span><span>{qtd(sel.quantidade)} {sel.unidade ?? ''}</span></div>
              <div className="flex justify-between gap-2"><span>Preço (do contrato)</span><span>{brl(sel.preco_unitario)}</span></div>
              <p className="text-[11px] text-gray-400 pt-0.5">O preço vem do contrato e não é editável.</p>
            </div>
          )}
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Quantidade executada {estorno ? '(estorno)' : ''} *</label>
            <Input value={quantidade} onChange={e => setQuantidade(e.target.value)} inputMode="decimal" placeholder="0" />
          </div>
          {sel && (
            <div className="flex justify-between text-sm text-gray-700">
              <span>Total do item</span>
              <span className="font-medium">{brl((estorno ? -Math.abs(parseNum(quantidade)) : parseNum(quantidade)) * (sel.preco_unitario ?? 0))}</span>
            </div>
          )}
          {erro && <p className="text-red-500 text-xs break-words">{erro}</p>}
          <div className="flex gap-2 pt-1">
            <Button variant="outline" className="flex-1" onClick={onClose}>Cancelar</Button>
            <Button className="flex-1 bg-amber-600 hover:bg-amber-700 text-white" onClick={salvar} disabled={saving}>
              {saving ? 'Salvando…' : (item ? 'Salvar' : 'Adicionar')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function ComentarioDialog({ titulo, texto, placeholder, exige, cls, onClose, onConfirm }: {
  titulo: string; texto: string; placeholder: string; exige: boolean; cls: string
  onClose: () => void; onConfirm: (comentario: string) => Promise<boolean>
}) {
  const [valor, setValor] = useState('')
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')
  async function confirmar() {
    if (exige && !valor.trim()) { setErro('O comentário é obrigatório.'); return }
    setSaving(true); setErro('')
    const ok = await onConfirm(valor)
    if (!ok) setSaving(false)
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{titulo}</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-2">
          <p className="text-sm text-gray-600">{texto}</p>
          <textarea value={valor} onChange={e => setValor(e.target.value)} rows={3} className={inputCls} placeholder={placeholder} />
          {erro && <p className="text-red-500 text-xs">{erro}</p>}
          <div className="flex gap-2 pt-1">
            <Button variant="outline" className="flex-1" onClick={onClose}>Voltar</Button>
            <Button className={`flex-1 text-white ${cls}`} onClick={confirmar} disabled={saving}>
              {saving ? 'Salvando…' : 'Confirmar'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

const inputCls = 'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
