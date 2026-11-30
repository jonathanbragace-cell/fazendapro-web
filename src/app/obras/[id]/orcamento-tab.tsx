'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Plus, Pencil, Trash2, ChevronRight, ChevronDown, Lock, Snowflake } from 'lucide-react'
import { brl, parseNum, TIPO_ITEM, TIPO_FILHO, TIPO_VALOR, DIVISAO } from '@/lib/obras'
import type { Version } from './obra-detail'

type Item = {
  id: string
  project_id: string
  parent_id: string | null
  tipo: string
  codigo: string | null
  descricao: string
  unidade: string | null
  quantidade: number | null
  preco_unitario: number | null
  total: number | null
  divisao: string | null
  custo_tipo: string
  environment_id: string | null
  cost_center_id: string | null
  observacoes: string | null
  percent_fisico: number
  escopo_totalmente_contratado: boolean
  ordem: number
  created_at: string
  // computados (v_budget_items)
  orcado_original: number
  orcado_atualizado: number
  percent_fisico_consolidado: number
}
type Totais = { orcado_original: number; orcado_atualizado: number; percent_fisico: number } | null
type Env = { id: string; nome: string }
type CC = { id: string; nome: string }

export function OrcamentoTab({
  projectId, canEdit, version, congelado, onVersionChange,
}: {
  projectId: string; canEdit: boolean; version: Version; congelado: boolean; onVersionChange: () => void
}) {
  const supabase = createClient()
  const [items, setItems] = useState<Item[]>([])
  const [totais, setTotais] = useState<Totais>(null)
  const [envs, setEnvs] = useState<Env[]>([])
  const [ccs, setCcs] = useState<CC[]>([])
  const [loading, setLoading] = useState(true)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [dialog, setDialog] = useState<{ mode: 'add' | 'edit'; parent: Item | null; item: Item | null } | null>(null)
  const [erroTopo, setErroTopo] = useState('')

  const load = useCallback(async () => {
    const [it, tot, en, cc] = await Promise.all([
      supabase.schema('obras').from('v_budget_items').select('*').eq('project_id', projectId),
      supabase.schema('obras').from('v_budget_project').select('*').eq('project_id', projectId).maybeSingle(),
      supabase.schema('obras').from('environments').select('id, nome').order('ordem'),
      supabase.schema('obras').from('cost_centers').select('id, nome').eq('project_id', projectId).order('nome'),
    ])
    setItems((it.data as Item[]) ?? [])
    setTotais((tot.data as Totais) ?? null)
    setEnvs((en.data as Env[]) ?? [])
    setCcs((cc.data as CC[]) ?? [])
    setLoading(false)
  }, [supabase, projectId])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- load assíncrono: setState ocorre após await, não no corpo síncrono
  useEffect(() => { load() }, [load])

  // Árvore: filhos por parent_id, ordenados por (ordem, created_at)
  const childrenOf = useMemo(() => {
    const m = new Map<string | null, Item[]>()
    for (const i of items) {
      const k = i.parent_id
      if (!m.has(k)) m.set(k, [])
      m.get(k)!.push(i)
    }
    for (const arr of m.values()) arr.sort((a, b) => a.ordem - b.ordem || a.created_at.localeCompare(b.created_at))
    return m
  }, [items])

  async function criarVersao() {
    setErroTopo('')
    const { error } = await supabase.schema('obras').from('budget_versions').insert({
      project_id: projectId, numero: 1, nome: 'Orçamento original', status: 'rascunho',
    })
    if (error) { setErroTopo(error.message); return }
    onVersionChange(); load()
  }

  async function congelar() {
    if (!version) return
    if (!confirm('Congelar o orçamento original?\n\nDepois de congelado, quantidade e preço dos itens não mudam mais — qualquer mudança passa a ser por alteração ou extra aprovado. Esta ação não pode ser desfeita.')) return
    setErroTopo('')
    const { error } = await supabase.schema('obras').from('budget_versions').update({ status: 'congelado' }).eq('id', version.id)
    if (error) { setErroTopo(error.message); return }
    onVersionChange(); load()
  }

  async function remover(it: Item) {
    if (!confirm(`Excluir "${it.descricao}" e tudo abaixo dele?`)) return
    setErroTopo('')
    const { error } = await supabase.schema('obras').from('budget_items').delete().eq('id', it.id)
    if (error) { setErroTopo(error.message); return } // mostra a mensagem do banco (em pt) se congelado
    load()
  }

  function toggle(id: string) { setCollapsed(p => ({ ...p, [id]: !p[id] })) }

  // ---- Sem versão ainda ----
  if (!loading && !version) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-6 text-center shadow-sm">
        <p className="text-gray-500 text-sm mb-4">Esta obra ainda não tem orçamento.</p>
        {canEdit ? (
          <Button onClick={criarVersao} className="bg-amber-600 hover:bg-amber-700 text-white gap-2">
            <Plus size={16} /> Criar orçamento
          </Button>
        ) : <p className="text-xs text-gray-400">Só quem edita o orçamento pode criar.</p>}
        {erroTopo && <p className="text-red-500 text-xs mt-3">{erroTopo}</p>}
      </div>
    )
  }

  const roots = childrenOf.get(null) ?? []

  return (
    <div className="space-y-4">
      {/* Totais */}
      <div className="grid grid-cols-3 gap-2">
        <Card titulo="Orçado original" valor={brl(totais?.orcado_original)} />
        <Card titulo="Orçado atualizado" valor={brl(totais?.orcado_atualizado)} destaque />
        <Card titulo="% físico" valor={`${(totais?.percent_fisico ?? 0).toFixed(1)}%`} />
      </div>

      {/* Barra de ações */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-gray-500">
          {congelado
            ? <span className="inline-flex items-center gap-1 text-amber-700"><Lock size={13} /> Congelado — qtd. e preço travados</span>
            : <span>Rascunho — edite livremente antes de congelar</span>}
        </div>
        {canEdit && (
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setDialog({ mode: 'add', parent: null, item: null })}
              className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 text-xs">
              <Plus size={14} /> Etapa
            </Button>
            {!congelado && (
              <Button size="sm" variant="outline" onClick={congelar} className="gap-1.5 text-xs">
                <Snowflake size={14} /> Congelar
              </Button>
            )}
          </div>
        )}
      </div>

      {erroTopo && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3 py-2">{erroTopo}</div>
      )}

      {/* Árvore */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <p className="text-sm text-gray-400 py-8 text-center">Carregando…</p>
        ) : roots.length === 0 ? (
          <p className="text-sm text-gray-400 py-8 text-center">Nenhuma etapa ainda. Comece adicionando uma etapa.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {roots.map(n => (
              <TreeNode key={n.id} node={n} depth={0} childrenOf={childrenOf} collapsed={collapsed}
                toggle={toggle} canEdit={canEdit}
                onAdd={(p) => setDialog({ mode: 'add', parent: p, item: null })}
                onEdit={(i) => setDialog({ mode: 'edit', parent: null, item: i })}
                onRemove={remover} />
            ))}
          </div>
        )}
      </div>

      {dialog && (
        <ItemDialog
          projectId={projectId} versionId={version!.id} congelado={congelado}
          mode={dialog.mode} parent={dialog.parent} item={dialog.item}
          envs={envs} ccs={ccs}
          onClose={() => setDialog(null)}
          onSaved={() => { setDialog(null); load() }}
        />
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

function TreeNode({
  node, depth, childrenOf, collapsed, toggle, canEdit, onAdd, onEdit, onRemove,
}: {
  node: Item; depth: number; childrenOf: Map<string | null, Item[]>
  collapsed: Record<string, boolean>; toggle: (id: string) => void; canEdit: boolean
  onAdd: (p: Item) => void; onEdit: (i: Item) => void; onRemove: (i: Item) => void
}) {
  const kids = childrenOf.get(node.id) ?? []
  const hasKids = kids.length > 0
  const isOpen = !collapsed[node.id]
  const isLeaf = !hasKids && TIPO_VALOR.includes(node.tipo)

  return (
    <div>
      <div className="flex items-start gap-2 px-3 py-2.5 hover:bg-gray-50" style={{ paddingLeft: 12 + depth * 16 }}>
        <button onClick={() => hasKids && toggle(node.id)} className="mt-0.5 text-gray-400 shrink-0 w-4">
          {hasKids ? (isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />) : <span className="inline-block w-[15px]" />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] uppercase tracking-wide font-semibold text-amber-700 bg-amber-50 rounded px-1.5 py-0.5">{TIPO_ITEM[node.tipo]}</span>
            {node.codigo && <span className="text-xs text-gray-400">{node.codigo}</span>}
            <span className="text-sm font-medium text-gray-900 break-words">{node.descricao}</span>
          </div>
          {/* Uma informação por linha quando aperta: valores sempre visíveis */}
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-gray-500">
            {isLeaf && (
              <span>{(node.quantidade ?? 0).toLocaleString('pt-BR')} {node.unidade ?? ''} × {brl(node.preco_unitario)}</span>
            )}
            <span className="font-semibold text-gray-700">{brl(node.orcado_atualizado)}</span>
            {node.orcado_atualizado !== node.orcado_original && (
              <span className="text-gray-400">(orig. {brl(node.orcado_original)})</span>
            )}
            <span>{(node.percent_fisico_consolidado ?? 0).toFixed(0)}% físico</span>
          </div>
        </div>

        {canEdit && (
          <div className="flex items-center gap-0.5 shrink-0">
            {node.tipo !== 'insumo' && (
              <button onClick={() => onAdd(node)} title={`Adicionar ${TIPO_ITEM[TIPO_FILHO[node.tipo]]}`}
                className="text-gray-300 hover:text-amber-600 p-1"><Plus size={15} /></button>
            )}
            <button onClick={() => onEdit(node)} title="Editar" className="text-gray-300 hover:text-amber-600 p-1"><Pencil size={14} /></button>
            <button onClick={() => onRemove(node)} title="Excluir" className="text-gray-300 hover:text-red-500 p-1"><Trash2 size={14} /></button>
          </div>
        )}
      </div>

      {hasKids && isOpen && kids.map(k => (
        <TreeNode key={k.id} node={k} depth={depth + 1} childrenOf={childrenOf} collapsed={collapsed}
          toggle={toggle} canEdit={canEdit} onAdd={onAdd} onEdit={onEdit} onRemove={onRemove} />
      ))}
    </div>
  )
}

function ItemDialog({
  projectId, versionId, congelado, mode, parent, item, envs, ccs, onClose, onSaved,
}: {
  projectId: string; versionId: string; congelado: boolean
  mode: 'add' | 'edit'; parent: Item | null; item: Item | null
  envs: Env[]; ccs: CC[]; onClose: () => void; onSaved: () => void
}) {
  const supabase = createClient()
  const defaultTipo = mode === 'add' ? (parent ? TIPO_FILHO[parent.tipo] : 'etapa') : item!.tipo
  const [tipo, setTipo] = useState(defaultTipo)
  const [form, setForm] = useState({
    codigo: item?.codigo ?? '',
    descricao: item?.descricao ?? '',
    unidade: item?.unidade ?? '',
    quantidade: item?.quantidade != null ? String(item.quantidade).replace('.', ',') : '',
    preco_unitario: item?.preco_unitario != null ? String(item.preco_unitario).replace('.', ',') : '',
    divisao: item?.divisao ?? '',
    custo_tipo: item?.custo_tipo ?? 'direto',
    environment_id: item?.environment_id ?? '',
    cost_center_id: item?.cost_center_id ?? '',
    percent_fisico: item?.percent_fisico != null ? String(item.percent_fisico) : '0',
    escopo_totalmente_contratado: item?.escopo_totalmente_contratado ?? false,
    observacoes: item?.observacoes ?? '',
  })
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')
  const isValor = TIPO_VALOR.includes(tipo)
  // Trava de qtd/preço: item novo congelado entra zerado; item existente congelado não muda qtd/preço.
  const travaValor = congelado && isValor

  function setF(k: string, v: string | boolean) { setForm(p => ({ ...p, [k]: v })) }

  async function salvar() {
    if (!form.descricao.trim()) { setErro('Descrição é obrigatória.'); return }
    setSaving(true); setErro('')
    const base: Record<string, unknown> = {
      codigo: form.codigo.trim() || null,
      descricao: form.descricao.trim(),
      unidade: form.unidade.trim() || null,
      divisao: form.divisao || null,
      custo_tipo: form.custo_tipo,
      environment_id: form.environment_id || null,
      cost_center_id: form.cost_center_id || null,
      percent_fisico: Math.max(0, Math.min(100, parseNum(form.percent_fisico))),
      escopo_totalmente_contratado: form.escopo_totalmente_contratado,
      observacoes: form.observacoes.trim() || null,
    }
    if (mode === 'add') {
      // valor zero quando congelado (o valor vem por extra aprovado)
      base.project_id = projectId
      base.budget_version_id = versionId
      base.parent_id = parent?.id ?? null
      base.tipo = tipo
      base.quantidade = isValor && !congelado ? parseNum(form.quantidade) : 0
      base.preco_unitario = isValor && !congelado ? parseNum(form.preco_unitario) : 0
      const { error } = await supabase.schema('obras').from('budget_items').insert(base)
      if (error) { setErro(error.message); setSaving(false); return }
    } else {
      // edição: qtd/preço só quando NÃO congelado (o banco bloqueia o resto)
      if (isValor && !congelado) {
        base.quantidade = parseNum(form.quantidade)
        base.preco_unitario = parseNum(form.preco_unitario)
      }
      const { error } = await supabase.schema('obras').from('budget_items').update(base).eq('id', item!.id)
      if (error) { setErro(error.message); setSaving(false); return }
    }
    setSaving(false); onSaved()
  }

  const podeTrocarTipo = mode === 'add'
  const tiposDisponiveis = parent ? [TIPO_FILHO[parent.tipo]] : ['etapa']

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {mode === 'add'
              ? `Nova ${TIPO_ITEM[tipo]}${parent ? ` em "${parent.descricao}"` : ''}`
              : `Editar ${TIPO_ITEM[item!.tipo]}`}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3 pt-2">
          {podeTrocarTipo && tiposDisponiveis.length > 1 && (
            <Campo label="Tipo">
              <select value={tipo} onChange={e => setTipo(e.target.value)} className={inputCls}>
                {tiposDisponiveis.map(t => <option key={t} value={t}>{TIPO_ITEM[t]}</option>)}
              </select>
            </Campo>
          )}

          <div className="grid grid-cols-3 gap-2">
            <Campo label="Código" className="col-span-1">
              <Input value={form.codigo} onChange={e => setF('codigo', e.target.value)} placeholder="01.1" />
            </Campo>
            <Campo label="Descrição *" className="col-span-2">
              <Input value={form.descricao} onChange={e => setF('descricao', e.target.value)} placeholder="Descrição" />
            </Campo>
          </div>

          {isValor && (
            <>
              {travaValor && (
                <div className="flex items-start gap-1.5 text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  <Lock size={13} className="mt-0.5 shrink-0" />
                  <span>Orçamento congelado: quantidade e preço travados. Mudança só por alteração/extra.</span>
                </div>
              )}
              <div className="grid grid-cols-3 gap-2">
                <Campo label="Unidade"><Input value={form.unidade} onChange={e => setF('unidade', e.target.value)} placeholder="m²" /></Campo>
                <Campo label="Quantidade">
                  <Input value={form.quantidade} onChange={e => setF('quantidade', e.target.value)} inputMode="decimal" disabled={travaValor} />
                </Campo>
                <Campo label="Preço unit.">
                  <Input value={form.preco_unitario} onChange={e => setF('preco_unitario', e.target.value)} inputMode="decimal" disabled={travaValor} />
                </Campo>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Campo label="Divisão">
                  <select value={form.divisao} onChange={e => setF('divisao', e.target.value)} className={inputCls}>
                    <option value="">—</option>
                    {Object.entries(DIVISAO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </Campo>
                <Campo label="Custo">
                  <select value={form.custo_tipo} onChange={e => setF('custo_tipo', e.target.value)} className={inputCls}>
                    <option value="direto">Direto</option>
                    <option value="indireto">Indireto</option>
                  </select>
                </Campo>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Campo label="Ambiente">
                  <select value={form.environment_id} onChange={e => setF('environment_id', e.target.value)} className={inputCls}>
                    <option value="">—</option>
                    {envs.map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}
                  </select>
                </Campo>
                <Campo label="Centro de custo">
                  <select value={form.cost_center_id} onChange={e => setF('cost_center_id', e.target.value)} className={inputCls}>
                    <option value="">—</option>
                    {ccs.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </select>
                </Campo>
              </div>
            </>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Campo label="% físico">
              <Input value={form.percent_fisico} onChange={e => setF('percent_fisico', e.target.value)} inputMode="decimal" />
            </Campo>
            <label className="flex items-center gap-2 text-sm text-gray-700 mt-6">
              <input type="checkbox" checked={form.escopo_totalmente_contratado}
                onChange={e => setF('escopo_totalmente_contratado', e.target.checked)} className="rounded" />
              Escopo contratado
            </label>
          </div>

          <Campo label="Observações">
            <textarea value={form.observacoes} onChange={e => setF('observacoes', e.target.value)} rows={2} className={inputCls} />
          </Campo>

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

const inputCls = 'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 disabled:bg-gray-100'

function Campo({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className="text-xs font-medium text-gray-600 block mb-1">{label}</label>
      {children}
    </div>
  )
}
