'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  Plus, ChevronRight, ArrowLeft, Check, X, Ban, Pause, Play, Square, Trash2, Ruler,
} from 'lucide-react'
import {
  brl, qtd, parseNum, fornecedorNome, STATUS_CONTRATO, STATUS_DECISAO, STATUS_MEDICAO,
} from '@/lib/obras'
import { MedicaoDetail } from './medicao-detail'

type Supplier = { id: string; razao_social: string | null; fantasia: string | null }
type Leaf = { id: string; codigo: string | null; descricao: string; unidade: string | null }

export type Contract = {
  id: string; numero: number; titulo: string; objeto: string | null; escopo: string | null
  status: string; valor_original: number | null; data_inicio: string | null; data_fim: string | null
  condicoes_pagamento: string | null; retencao_percent: number | null; motivo_cancelamento: string | null
  observacoes: string | null; supplier_id: string; suppliers?: Supplier | null
}
type Totals = {
  contract_id: string; valor_original: number; aditivos: number; valor_atual: number
  medido_aprovado: number; saldo: number; retido: number
}
export type ContractItem = {
  id: string; contract_id: string; budget_item_id: string; descricao: string; unidade: string | null
  quantidade: number | null; preco_unitario: number | null; total: number | null
}
type Amendment = {
  id: string; numero: number; descricao: string; valor_delta: number | null; novo_data_fim: string | null
  motivo: string | null; status: string; decisao_comentario: string | null; created_at: string
}
type Measurement = {
  id: string; numero: number; periodo_inicio: string | null; periodo_fim: string | null
  status: string; valor_bruto: number | null; desconto: number | null; retencao: number | null
  valor_liquido: number | null
}

// ============================================================================
// Aba Contratos — lista + detalhe
// ============================================================================
export function ContratosTab({ projectId, canEdit, isAdmin }: { projectId: string; canEdit: boolean; isAdmin: boolean }) {
  const supabase = createClient()
  const [rows, setRows] = useState<Contract[]>([])
  const [loading, setLoading] = useState(true)
  const [openId, setOpenId] = useState<string | null>(null)
  const [novo, setNovo] = useState(false)

  const load = useCallback(async () => {
    const { data } = await supabase.schema('obras').from('contracts')
      .select('id, numero, titulo, objeto, escopo, status, valor_original, data_inicio, data_fim, condicoes_pagamento, retencao_percent, motivo_cancelamento, observacoes, supplier_id, suppliers(id, razao_social, fantasia)')
      .eq('project_id', projectId).order('numero', { ascending: false })
    setRows((data as unknown as Contract[]) ?? [])
    setLoading(false)
  }, [supabase, projectId])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- load assíncrono: setState ocorre após await
  useEffect(() => { load() }, [load])

  if (openId) {
    return <ContratoDetail projectId={projectId} contractId={openId} canEdit={canEdit} isAdmin={isAdmin}
      onBack={() => { setOpenId(null); load() }} />
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-gray-500">Contratos com fornecedores, aditivos e medições.</p>
        {canEdit && (
          <Button size="sm" onClick={() => setNovo(true)} className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 text-xs shrink-0">
            <Plus size={14} /> Novo contrato
          </Button>
        )}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <p className="text-sm text-gray-400 py-8 text-center">Carregando…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-gray-400 py-8 text-center">Nenhum contrato ainda.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {rows.map(c => (
              <button key={c.id} onClick={() => setOpenId(c.id)} className="w-full text-left px-4 py-3 hover:bg-gray-50 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-gray-400">#{c.numero}</span>
                    <span className="text-sm font-semibold text-gray-900 break-words">{c.titulo}</span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-gray-500">
                    <ContratoStatus status={c.status} />
                    <span className="break-words">{fornecedorNome(c.suppliers)}</span>
                    <span>{brl(c.valor_original)}</span>
                  </div>
                </div>
                <ChevronRight size={16} className="text-gray-300 shrink-0" />
              </button>
            ))}
          </div>
        )}
      </div>

      {novo && <NovoContratoDialog projectId={projectId} onClose={() => setNovo(false)} onSaved={() => { setNovo(false); load() }} />}
    </div>
  )
}

export function ContratoStatus({ status }: { status: string }) {
  const map: Record<string, string> = {
    rascunho: 'text-gray-600 bg-gray-50 border-gray-200',
    ativo: 'text-green-700 bg-green-50 border-green-200',
    suspenso: 'text-amber-700 bg-amber-50 border-amber-200',
    encerrado: 'text-blue-700 bg-blue-50 border-blue-200',
    cancelado: 'text-red-600 bg-red-50 border-red-200',
  }
  return (
    <span className={`inline-flex items-center text-[11px] font-medium rounded-full px-2 py-0.5 border ${map[status] ?? map.rascunho}`}>
      {STATUS_CONTRATO[status] ?? status}
    </span>
  )
}

function DecisaoStatus({ status }: { status: string }) {
  const map: Record<string, string> = {
    pendente: 'text-amber-700 bg-amber-50 border-amber-200',
    aprovado: 'text-green-700 bg-green-50 border-green-200',
    recusado: 'text-red-600 bg-red-50 border-red-200',
  }
  return (
    <span className={`inline-flex items-center text-[11px] font-medium rounded-full px-2 py-0.5 border ${map[status] ?? map.pendente}`}>
      {STATUS_DECISAO[status] ?? status}
    </span>
  )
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

// ============================================================================
// Detalhe do contrato
// ============================================================================
function ContratoDetail({ projectId, contractId, canEdit, isAdmin, onBack }: {
  projectId: string; contractId: string; canEdit: boolean; isAdmin: boolean; onBack: () => void
}) {
  const supabase = createClient()
  const [contract, setContract] = useState<Contract | null>(null)
  const [totals, setTotals] = useState<Totals | null>(null)
  const [items, setItems] = useState<ContractItem[]>([])
  const [amendments, setAmendments] = useState<Amendment[]>([])
  const [measurements, setMeasurements] = useState<Measurement[]>([])
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [medId, setMedId] = useState<string | null>(null)

  // diálogos
  const [addItem, setAddItem] = useState(false)
  const [editItem, setEditItem] = useState<ContractItem | null>(null)
  const [statusAcao, setStatusAcao] = useState<null | { novo: string; titulo: string; pedeMotivo: boolean }>(null)
  const [novoAditivo, setNovoAditivo] = useState(false)
  const [decisaoAditivo, setDecisaoAditivo] = useState<null | { id: string; aprovar: boolean }>(null)
  const [novaMedicao, setNovaMedicao] = useState(false)

  const load = useCallback(async () => {
    const [c, t, it, ad, md] = await Promise.all([
      supabase.schema('obras').from('contracts')
        .select('id, numero, titulo, objeto, escopo, status, valor_original, data_inicio, data_fim, condicoes_pagamento, retencao_percent, motivo_cancelamento, observacoes, supplier_id, suppliers(id, razao_social, fantasia)')
        .eq('id', contractId).maybeSingle(),
      supabase.schema('obras').from('v_contract_totals')
        .select('contract_id, valor_original, aditivos, valor_atual, medido_aprovado, saldo, retido')
        .eq('contract_id', contractId).maybeSingle(),
      supabase.schema('obras').from('contract_items')
        .select('id, contract_id, budget_item_id, descricao, unidade, quantidade, preco_unitario, total')
        .eq('contract_id', contractId).order('created_at'),
      supabase.schema('obras').from('contract_amendments')
        .select('id, numero, descricao, valor_delta, novo_data_fim, motivo, status, decisao_comentario, created_at')
        .eq('contract_id', contractId).order('numero', { ascending: false }),
      supabase.schema('obras').from('measurements')
        .select('id, numero, periodo_inicio, periodo_fim, status, valor_bruto, desconto, retencao, valor_liquido')
        .eq('contract_id', contractId).order('numero', { ascending: false }),
    ])
    setContract((c.data as unknown as Contract) ?? null)
    setTotals((t.data as Totals) ?? null)
    setItems((it.data as ContractItem[]) ?? [])
    setAmendments((ad.data as Amendment[]) ?? [])
    setMeasurements((md.data as Measurement[]) ?? [])
    setLoading(false)
  }, [supabase, contractId])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- load assíncrono: setState ocorre após await
  useEffect(() => { load() }, [load])

  async function mudarStatus(novo: string, comentario: string, motivo: string) {
    setErro('')
    const patch: Record<string, string | null> = { status: novo }
    if (novo === 'cancelado') patch.motivo_cancelamento = motivo.trim() || null
    else patch.decisao_comentario = comentario.trim() || null
    const { error } = await supabase.schema('obras').from('contracts').update(patch).eq('id', contractId)
    if (error) { setErro(error.message); return false }
    setStatusAcao(null); load(); return true
  }

  async function removerItem(id: string) {
    setErro('')
    const { error } = await supabase.schema('obras').from('contract_items').delete().eq('id', id)
    if (error) { setErro(error.message); return }
    load()
  }

  async function decidirAditivo(id: string, aprovar: boolean, comentario: string) {
    setErro('')
    const { error } = await supabase.schema('obras').from('contract_amendments')
      .update({ status: aprovar ? 'aprovado' : 'recusado', decisao_comentario: comentario.trim() || null })
      .eq('id', id)
    if (error) { setErro(error.message); return false }
    setDecisaoAditivo(null); load(); return true
  }

  if (medId && contract) {
    return <MedicaoDetail projectId={projectId} contractId={contractId} measurementId={medId} contractStatus={contract.status}
      retencaoPercent={contract.retencao_percent ?? 0} canEdit={canEdit} isAdmin={isAdmin}
      onBack={() => { setMedId(null); load() }} />
  }

  if (loading) return <p className="text-sm text-gray-400 py-8 text-center">Carregando…</p>
  if (!contract) return (
    <div className="space-y-3">
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700"><ArrowLeft size={15} /> Contratos</button>
      <p className="text-sm text-gray-400 py-8 text-center">Contrato não encontrado.</p>
    </div>
  )

  const st = contract.status
  const rascunho = st === 'rascunho'
  const ativoOuSusp = st === 'ativo' || st === 'suspenso'
  const t = totals

  // Ações de status (admin). Cancelar a partir de rascunho é livre (canEdit).
  const acoes: { novo: string; label: string; icon: typeof Play; cls: string; admin: boolean; pedeMotivo: boolean }[] = []
  if (rascunho) {
    acoes.push({ novo: 'ativo', label: 'Ativar', icon: Play, cls: 'bg-amber-600 hover:bg-amber-700 text-white', admin: true, pedeMotivo: false })
    acoes.push({ novo: 'cancelado', label: 'Cancelar', icon: Ban, cls: 'text-red-600 border-red-200 hover:bg-red-50', admin: false, pedeMotivo: true })
  } else if (st === 'ativo') {
    acoes.push({ novo: 'suspenso', label: 'Suspender', icon: Pause, cls: 'text-amber-700 border-amber-200 hover:bg-amber-50', admin: true, pedeMotivo: false })
    acoes.push({ novo: 'encerrado', label: 'Encerrar', icon: Square, cls: 'text-blue-700 border-blue-200 hover:bg-blue-50', admin: true, pedeMotivo: false })
    acoes.push({ novo: 'cancelado', label: 'Cancelar', icon: Ban, cls: 'text-red-600 border-red-200 hover:bg-red-50', admin: true, pedeMotivo: true })
  } else if (st === 'suspenso') {
    acoes.push({ novo: 'ativo', label: 'Reativar', icon: Play, cls: 'bg-amber-600 hover:bg-amber-700 text-white', admin: true, pedeMotivo: false })
    acoes.push({ novo: 'encerrado', label: 'Encerrar', icon: Square, cls: 'text-blue-700 border-blue-200 hover:bg-blue-50', admin: true, pedeMotivo: false })
    acoes.push({ novo: 'cancelado', label: 'Cancelar', icon: Ban, cls: 'text-red-600 border-red-200 hover:bg-red-50', admin: true, pedeMotivo: true })
  }
  const acoesVisiveis = acoes.filter(a => (a.admin ? isAdmin : canEdit))

  const linhasTotais = t ? [
    { label: 'Valor original', valor: t.valor_original },
    { label: 'Aditivos aprovados', valor: t.aditivos },
    { label: 'Valor atual', valor: t.valor_atual, forte: true },
    { label: 'Medido', valor: t.medido_aprovado },
    { label: 'Saldo', valor: t.saldo, forte: true },
    { label: 'Retido', valor: t.retido },
  ] : []

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700"><ArrowLeft size={15} /> Contratos</button>

      <div className="min-w-0">
        <h2 className="text-lg font-bold text-gray-900 break-words">#{contract.numero} · {contract.titulo}</h2>
        <p className="text-sm text-gray-500 break-words">{fornecedorNome(contract.suppliers)}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <ContratoStatus status={st} />
          {contract.retencao_percent != null && contract.retencao_percent > 0 && (
            <span className="text-xs text-gray-500">Retenção {qtd(contract.retencao_percent)}%</span>
          )}
        </div>
      </div>

      {contract.objeto && <p className="text-sm text-gray-600 break-words">{contract.objeto}</p>}

      {st === 'cancelado' && contract.motivo_cancelamento && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3 py-2">
          <b>Cancelado:</b> {contract.motivo_cancelamento}
        </div>
      )}
      {erro && <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3 py-2 break-words">{erro}</div>}

      {/* Cartão do contrato — um valor por linha */}
      <section className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100">
          <h3 className="text-sm font-semibold text-gray-800">Valores do contrato</h3>
        </div>
        <div className="divide-y divide-gray-100">
          {linhasTotais.map(l => (
            <div key={l.label} className="px-4 py-2.5 flex items-center justify-between gap-3">
              <span className={`text-sm ${l.forte ? 'font-semibold text-gray-800' : 'text-gray-500'}`}>{l.label}</span>
              <span className={`text-sm shrink-0 ${l.forte ? 'font-bold text-gray-900' : 'text-gray-700'}`}>{brl(l.valor)}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Ações de status */}
      {acoesVisiveis.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {acoesVisiveis.map(a => {
            const Icon = a.icon
            const outline = !a.cls.startsWith('bg-')
            return (
              <Button key={a.novo} size="sm" variant={outline ? 'outline' : undefined}
                onClick={() => setStatusAcao({ novo: a.novo, titulo: a.label, pedeMotivo: a.pedeMotivo })}
                className={`gap-1.5 text-xs ${a.cls}`}>
                <Icon size={14} /> {a.label}
              </Button>
            )
          })}
        </div>
      )}

      {/* Itens do contrato */}
      <section className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-gray-800">Itens do contrato</h3>
          {rascunho && canEdit && (
            <Button size="sm" variant="outline" onClick={() => setAddItem(true)} className="gap-1 text-xs border-amber-200 text-amber-700 hover:bg-amber-50">
              <Plus size={13} /> Item
            </Button>
          )}
        </div>
        {items.length === 0 ? (
          <p className="text-sm text-gray-400 py-6 text-center">Nenhum item. {rascunho ? 'Adicione itens para ativar o contrato.' : ''}</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {items.map(i => {
              const editavel = rascunho && canEdit
              return (
                <div key={i.id} className="px-4 py-2.5 flex items-start justify-between gap-3">
                  {editavel ? (
                    <button onClick={() => setEditItem(i)} className="min-w-0 text-left">
                      <p className="text-sm text-gray-800 break-words">{i.descricao}</p>
                      <p className="text-xs text-gray-500">{qtd(i.quantidade)} {i.unidade ?? ''} × {brl(i.preco_unitario)}</p>
                      <p className="text-[11px] text-amber-700 mt-0.5">Toque para editar</p>
                    </button>
                  ) : (
                    <div className="min-w-0">
                      <p className="text-sm text-gray-800 break-words">{i.descricao}</p>
                      <p className="text-xs text-gray-500">{qtd(i.quantidade)} {i.unidade ?? ''} × {brl(i.preco_unitario)}</p>
                    </div>
                  )}
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-medium text-gray-700">{brl(i.total)}</span>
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
        {!rascunho && (
          <div className="px-4 py-2 border-t border-gray-100 bg-gray-50/50">
            <p className="text-[11px] text-gray-400">Contrato ativado: itens só mudam por aditivo.</p>
          </div>
        )}
      </section>

      {/* Aditivos */}
      <section className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-gray-800">Aditivos</h3>
          {canEdit && ativoOuSusp && (
            <Button size="sm" variant="outline" onClick={() => setNovoAditivo(true)} className="gap-1 text-xs border-amber-200 text-amber-700 hover:bg-amber-50">
              <Plus size={13} /> Aditivo
            </Button>
          )}
        </div>
        {amendments.length === 0 ? (
          <p className="text-sm text-gray-400 py-6 text-center">Nenhum aditivo.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {amendments.map(a => {
              const reducao = (a.valor_delta ?? 0) < 0
              return (
                <div key={a.id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs text-gray-400">#{a.numero}</span>
                        <DecisaoStatus status={a.status} />
                      </div>
                      <p className="text-sm text-gray-800 break-words mt-0.5">{a.descricao}</p>
                      {a.novo_data_fim && <p className="text-xs text-gray-500">Novo prazo: {new Date(a.novo_data_fim + 'T00:00').toLocaleDateString('pt-BR')}</p>}
                      {a.motivo && <p className="text-[11px] text-gray-400 mt-0.5">Motivo: {a.motivo}</p>}
                      {a.decisao_comentario && <p className="text-[11px] text-gray-400 mt-0.5">Decisão: {a.decisao_comentario}</p>}
                    </div>
                    <span className={`text-sm font-medium shrink-0 ${reducao ? 'text-red-600' : 'text-gray-700'}`}>{brl(a.valor_delta)}</span>
                  </div>
                  {a.status === 'pendente' && isAdmin && (
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" onClick={() => setDecisaoAditivo({ id: a.id, aprovar: true })} className="gap-1 text-xs bg-green-600 hover:bg-green-700 text-white">
                        <Check size={13} /> Aprovar
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setDecisaoAditivo({ id: a.id, aprovar: false })} className="gap-1 text-xs text-red-600 border-red-200 hover:bg-red-50">
                        <X size={13} /> Recusar
                      </Button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Medições */}
      <section className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-gray-800 inline-flex items-center gap-1.5"><Ruler size={15} className="text-gray-400" /> Medições</h3>
          {canEdit && ativoOuSusp && (
            <Button size="sm" variant="outline" onClick={() => setNovaMedicao(true)} className="gap-1 text-xs border-amber-200 text-amber-700 hover:bg-amber-50">
              <Plus size={13} /> Medição
            </Button>
          )}
        </div>
        {measurements.length === 0 ? (
          <p className="text-sm text-gray-400 py-6 text-center">Nenhuma medição.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {measurements.map(m => (
              <button key={m.id} onClick={() => setMedId(m.id)} className="w-full text-left px-4 py-3 hover:bg-gray-50 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-gray-400">Medição #{m.numero}</span>
                    <MedicaoStatus status={m.status} />
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {m.periodo_inicio ? new Date(m.periodo_inicio + 'T00:00').toLocaleDateString('pt-BR') : '—'}
                    {m.periodo_fim ? ` a ${new Date(m.periodo_fim + 'T00:00').toLocaleDateString('pt-BR')}` : ''}
                    {' · líquido '}{brl(m.valor_liquido)}
                  </p>
                </div>
                <ChevronRight size={16} className="text-gray-300 shrink-0" />
              </button>
            ))}
          </div>
        )}
      </section>

      {addItem && <ContratoItemDialog projectId={projectId} contractId={contractId}
        onClose={() => setAddItem(false)} onSaved={() => { setAddItem(false); load() }} />}
      {editItem && <ContratoItemDialog projectId={projectId} contractId={contractId} item={editItem}
        onClose={() => setEditItem(null)} onSaved={() => { setEditItem(null); load() }} />}
      {statusAcao && <StatusDialog acao={statusAcao}
        onClose={() => setStatusAcao(null)} onConfirm={(com, mot) => mudarStatus(statusAcao.novo, com, mot)} />}
      {novoAditivo && <NovoAditivoDialog projectId={projectId} contractId={contractId}
        onClose={() => setNovoAditivo(false)} onSaved={() => { setNovoAditivo(false); load() }} />}
      {decisaoAditivo && <DecisaoDialog aprovar={decisaoAditivo.aprovar}
        onClose={() => setDecisaoAditivo(null)} onConfirm={(com) => decidirAditivo(decisaoAditivo.id, decisaoAditivo.aprovar, com)} />}
      {novaMedicao && <NovaMedicaoDialog projectId={projectId} contractId={contractId}
        onClose={() => setNovaMedicao(false)} onSaved={(id) => { setNovaMedicao(false); load(); setMedId(id) }} />}
    </div>
  )
}

// ============================================================================
// Diálogos
// ============================================================================
function NovoContratoDialog({ projectId, onClose, onSaved }: { projectId: string; onClose: () => void; onSaved: () => void }) {
  const supabase = createClient()
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [form, setForm] = useState({
    supplier_id: '', titulo: '', objeto: '', escopo: '', retencao_percent: '',
    data_inicio: '', data_fim: '', condicoes_pagamento: '', observacoes: '',
  })
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')
  function setF(k: string, v: string) { setForm(p => ({ ...p, [k]: v })) }

  useEffect(() => {
    supabase.schema('obras').from('suppliers').select('id, razao_social, fantasia').order('razao_social')
      .then(({ data }) => setSuppliers((data as Supplier[]) ?? []))
  }, [supabase])

  async function salvar() {
    if (!form.supplier_id) { setErro('Escolha o fornecedor.'); return }
    if (!form.titulo.trim()) { setErro('O título é obrigatório.'); return }
    setSaving(true); setErro('')
    const { data: ult } = await supabase.schema('obras').from('contracts')
      .select('numero').eq('project_id', projectId).order('numero', { ascending: false }).limit(1).maybeSingle()
    const numero = ((ult as { numero: number } | null)?.numero ?? 0) + 1
    const { error } = await supabase.schema('obras').from('contracts').insert({
      project_id: projectId, numero, supplier_id: form.supplier_id, titulo: form.titulo.trim(),
      objeto: form.objeto.trim() || null, escopo: form.escopo.trim() || null,
      retencao_percent: parseNum(form.retencao_percent), data_inicio: form.data_inicio || null,
      data_fim: form.data_fim || null, condicoes_pagamento: form.condicoes_pagamento.trim() || null,
      observacoes: form.observacoes.trim() || null,
    })
    if (error) { setErro(error.message); setSaving(false); return }
    setSaving(false); onSaved()
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md max-h-[88vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Novo contrato</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-2">
          <p className="text-xs text-gray-500">O contrato nasce como rascunho. Adicione os itens e depois ative.</p>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Fornecedor *</label>
            <select value={form.supplier_id} onChange={e => setF('supplier_id', e.target.value)} className={inputCls}>
              <option value="">Selecione…</option>
              {suppliers.map(s => <option key={s.id} value={s.id}>{fornecedorNome(s)}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Título *</label>
            <Input value={form.titulo} onChange={e => setF('titulo', e.target.value)} placeholder="Ex.: Estrutura e alvenaria" />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Objeto</label>
            <textarea value={form.objeto} onChange={e => setF('objeto', e.target.value)} rows={2} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Retenção (%)</label>
              <Input value={form.retencao_percent} onChange={e => setF('retencao_percent', e.target.value)} inputMode="decimal" placeholder="0" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Pagamento</label>
              <Input value={form.condicoes_pagamento} onChange={e => setF('condicoes_pagamento', e.target.value)} placeholder="Ex.: 30 dias" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Início</label>
              <Input type="date" value={form.data_inicio} onChange={e => setF('data_inicio', e.target.value)} />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Prazo (fim)</label>
              <Input type="date" value={form.data_fim} onChange={e => setF('data_fim', e.target.value)} />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Observações</label>
            <textarea value={form.observacoes} onChange={e => setF('observacoes', e.target.value)} rows={2} className={inputCls} />
          </div>
          {erro && <p className="text-red-500 text-xs break-words">{erro}</p>}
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

function ContratoItemDialog({ projectId, contractId, item, onClose, onSaved }: {
  projectId: string; contractId: string; item?: ContractItem; onClose: () => void; onSaved: () => void
}) {
  const supabase = createClient()
  const num = (n: number | null | undefined) => (n != null ? String(n).replace('.', ',') : '')
  const [leaves, setLeaves] = useState<Leaf[]>([])
  const [budgetItemId, setBudgetItemId] = useState(item?.budget_item_id ?? '')
  const [form, setForm] = useState({
    descricao: item?.descricao ?? '', unidade: item?.unidade ?? '',
    quantidade: num(item?.quantidade), preco_unitario: num(item?.preco_unitario),
  })
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')
  function setF(k: string, v: string) { setForm(p => ({ ...p, [k]: v })) }

  useEffect(() => {
    supabase.schema('obras').from('v_budget_items')
      .select('id, codigo, descricao, unidade, tipo').eq('project_id', projectId).in('tipo', ['item', 'insumo'])
      .then(({ data }) => setLeaves((data as Leaf[]) ?? []))
  }, [supabase, projectId])

  function escolherLeaf(id: string) {
    setBudgetItemId(id)
    const l = leaves.find(x => x.id === id)
    if (l) setForm(p => ({ ...p, descricao: (l.codigo ? `${l.codigo} — ` : '') + l.descricao, unidade: l.unidade ?? '' }))
  }

  async function salvar() {
    if (!budgetItemId) { setErro('Escolha o item do orçamento.'); return }
    if (!form.descricao.trim()) { setErro('A descrição é obrigatória.'); return }
    setSaving(true); setErro('')
    const dados = {
      budget_item_id: budgetItemId, descricao: form.descricao.trim(), unidade: form.unidade.trim() || null,
      quantidade: parseNum(form.quantidade), preco_unitario: parseNum(form.preco_unitario),
    }
    const { error } = item
      ? await supabase.schema('obras').from('contract_items').update(dados).eq('id', item.id)
      : await supabase.schema('obras').from('contract_items').insert({ contract_id: contractId, project_id: projectId, ...dados })
    if (error) { setErro(error.message); setSaving(false); return }
    setSaving(false); onSaved()
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{item ? 'Editar item' : 'Adicionar item'}</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-2">
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Item do orçamento *</label>
            <select value={budgetItemId} onChange={e => escolherLeaf(e.target.value)} className={inputCls}>
              <option value="">Selecione…</option>
              {leaves.map(l => <option key={l.id} value={l.id}>{(l.codigo ? `${l.codigo} — ` : '') + l.descricao}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Descrição *</label>
            <Input value={form.descricao} onChange={e => setF('descricao', e.target.value)} />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Qtd.</label>
              <Input value={form.quantidade} onChange={e => setF('quantidade', e.target.value)} inputMode="decimal" placeholder="0" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Unid.</label>
              <Input value={form.unidade} onChange={e => setF('unidade', e.target.value)} />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Preço</label>
              <Input value={form.preco_unitario} onChange={e => setF('preco_unitario', e.target.value)} inputMode="decimal" placeholder="0" />
            </div>
          </div>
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

function StatusDialog({ acao, onClose, onConfirm }: {
  acao: { novo: string; titulo: string; pedeMotivo: boolean }
  onClose: () => void; onConfirm: (comentario: string, motivo: string) => Promise<boolean>
}) {
  const [texto, setTexto] = useState('')
  const [saving, setSaving] = useState(false)
  const motivo = acao.pedeMotivo
  async function confirmar() {
    setSaving(true)
    const ok = await onConfirm(motivo ? '' : texto, motivo ? texto : '')
    if (!ok) setSaving(false)
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{acao.titulo} contrato</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-2">
          <p className="text-sm text-gray-600">
            {motivo
              ? 'O contrato fica registrado como cancelado (não é excluído). Informe o motivo.'
              : 'Esta decisão fica registrada no contrato. Escreva um comentário.'}
          </p>
          <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={3} className={inputCls}
            placeholder={motivo ? 'Motivo do cancelamento' : 'Comentário da decisão'} />
          <div className="flex gap-2 pt-1">
            <Button variant="outline" className="flex-1" onClick={onClose}>Voltar</Button>
            <Button className={`flex-1 text-white ${motivo ? 'bg-red-600 hover:bg-red-700' : 'bg-amber-600 hover:bg-amber-700'}`}
              onClick={confirmar} disabled={saving}>
              {saving ? 'Salvando…' : acao.titulo}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function NovoAditivoDialog({ projectId, contractId, onClose, onSaved }: {
  projectId: string; contractId: string; onClose: () => void; onSaved: () => void
}) {
  const supabase = createClient()
  const [form, setForm] = useState({ descricao: '', valor_delta: '', novo_data_fim: '', motivo: '' })
  const [reducao, setReducao] = useState(false)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')
  function setF(k: string, v: string) { setForm(p => ({ ...p, [k]: v })) }

  async function salvar() {
    if (!form.descricao.trim()) { setErro('A descrição é obrigatória.'); return }
    const v = parseNum(form.valor_delta)
    if (reducao && !form.motivo.trim()) { setErro('Aditivo de redução (estorno) exige motivo.'); return }
    setSaving(true); setErro('')
    const { data: ult } = await supabase.schema('obras').from('contract_amendments')
      .select('numero').eq('contract_id', contractId).order('numero', { ascending: false }).limit(1).maybeSingle()
    const numero = ((ult as { numero: number } | null)?.numero ?? 0) + 1
    const { error } = await supabase.schema('obras').from('contract_amendments').insert({
      contract_id: contractId, project_id: projectId, numero, descricao: form.descricao.trim(),
      valor_delta: reducao ? -Math.abs(v) : v, novo_data_fim: form.novo_data_fim || null,
      motivo: form.motivo.trim() || null,
    })
    if (error) { setErro(error.message); setSaving(false); return }
    setSaving(false); onSaved()
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Novo aditivo</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-2">
          <p className="text-xs text-gray-500">O aditivo nasce pendente. Só administrador ou diretor aprova; só aprovado soma ao valor.</p>
          <label className="flex items-start gap-2 text-xs text-gray-600 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">
            <input type="checkbox" checked={reducao} onChange={e => setReducao(e.target.checked)} className="mt-0.5 rounded" />
            <span>Aditivo de <b>redução</b> (estorno): o valor entra negativo. Exige motivo.</span>
          </label>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Descrição *</label>
            <textarea value={form.descricao} onChange={e => setF('descricao', e.target.value)} rows={2} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Valor {reducao ? '(redução)' : ''}</label>
              <Input value={form.valor_delta} onChange={e => setF('valor_delta', e.target.value)} inputMode="decimal" placeholder="0" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Novo prazo</label>
              <Input type="date" value={form.novo_data_fim} onChange={e => setF('novo_data_fim', e.target.value)} />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Motivo {reducao ? '*' : ''}</label>
            <Input value={form.motivo} onChange={e => setF('motivo', e.target.value)} />
          </div>
          {erro && <p className="text-red-500 text-xs break-words">{erro}</p>}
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

function DecisaoDialog({ aprovar, onClose, onConfirm }: {
  aprovar: boolean; onClose: () => void; onConfirm: (comentario: string) => Promise<boolean>
}) {
  const [texto, setTexto] = useState('')
  const [saving, setSaving] = useState(false)
  async function confirmar() {
    setSaving(true)
    const ok = await onConfirm(texto)
    if (!ok) setSaving(false)
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{aprovar ? 'Aprovar' : 'Recusar'} aditivo</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-2">
          <p className="text-sm text-gray-600">A decisão exige um comentário e fica registrada. Depois de decidido, o aditivo é imutável.</p>
          <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={3} className={inputCls} placeholder="Comentário da decisão" />
          <div className="flex gap-2 pt-1">
            <Button variant="outline" className="flex-1" onClick={onClose}>Voltar</Button>
            <Button className={`flex-1 text-white ${aprovar ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'}`}
              onClick={confirmar} disabled={saving}>
              {saving ? 'Salvando…' : (aprovar ? 'Aprovar' : 'Recusar')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function NovaMedicaoDialog({ projectId, contractId, onClose, onSaved }: {
  projectId: string; contractId: string; onClose: () => void; onSaved: (id: string) => void
}) {
  const supabase = createClient()
  const [form, setForm] = useState({ periodo_inicio: '', periodo_fim: '', desconto: '', observacoes: '' })
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')
  function setF(k: string, v: string) { setForm(p => ({ ...p, [k]: v })) }

  async function salvar() {
    setSaving(true); setErro('')
    const { data: ult } = await supabase.schema('obras').from('measurements')
      .select('numero').eq('contract_id', contractId).order('numero', { ascending: false }).limit(1).maybeSingle()
    const numero = ((ult as { numero: number } | null)?.numero ?? 0) + 1
    const { data, error } = await supabase.schema('obras').from('measurements').insert({
      project_id: projectId, contract_id: contractId, numero,
      periodo_inicio: form.periodo_inicio || null, periodo_fim: form.periodo_fim || null,
      desconto: parseNum(form.desconto), observacoes: form.observacoes.trim() || null,
    }).select('id').single()
    if (error || !data) { setErro(error?.message ?? 'Falha ao criar medição.'); setSaving(false); return }
    setSaving(false); onSaved((data as { id: string }).id)
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Nova medição</DialogTitle></DialogHeader>
        <div className="space-y-3 pt-2">
          <p className="text-xs text-gray-500">A medição nasce como rascunho. Depois, adicione os itens medidos.</p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Início do período</label>
              <Input type="date" value={form.periodo_inicio} onChange={e => setF('periodo_inicio', e.target.value)} />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Fim do período</label>
              <Input type="date" value={form.periodo_fim} onChange={e => setF('periodo_fim', e.target.value)} />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Desconto (R$)</label>
            <Input value={form.desconto} onChange={e => setF('desconto', e.target.value)} inputMode="decimal" placeholder="0" />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Observações</label>
            <textarea value={form.observacoes} onChange={e => setF('observacoes', e.target.value)} rows={2} className={inputCls} />
          </div>
          {erro && <p className="text-red-500 text-xs break-words">{erro}</p>}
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
