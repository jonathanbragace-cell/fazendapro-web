'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { ArrowLeft, Lock, ListTree, FileDiff, ShieldAlert, ShoppingCart, FileSignature } from 'lucide-react'
import { STATUS_OBRA } from '@/lib/obras'
import { OrcamentoTab } from './orcamento-tab'
import { AlteracoesTab } from './alteracoes-tab'
import { ContingenciaTab } from './contingencia-tab'
import { SuprimentosTab } from './suprimentos-tab'
import { ContratosTab } from './contratos-tab'

type Obra = { id: string; nome: string; cidade?: string | null; uf?: string | null; status: string }
export type Version = { id: string; numero: number; nome: string; status: string; congelado_em: string | null } | null

type Tab = 'orcamento' | 'alteracoes' | 'contingencia' | 'suprimentos' | 'contratos'

export function ObraDetail({ obra, isAdmin, canEdit }: { obra: Obra; isAdmin: boolean; canEdit: boolean }) {
  const supabase = createClient()
  const [tab, setTab] = useState<Tab>('orcamento')
  const [version, setVersion] = useState<Version>(null)
  const [loadingV, setLoadingV] = useState(true)

  const fetchVersion = useCallback(async () => {
    const { data } = await supabase
      .schema('obras')
      .from('budget_versions')
      .select('id, numero, nome, status, congelado_em')
      .eq('project_id', obra.id)
      .order('numero', { ascending: false })
      .limit(1)
      .maybeSingle()
    setVersion((data as Version) ?? null)
    setLoadingV(false)
  }, [supabase, obra.id])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- load assíncrono: setState ocorre após await, não no corpo síncrono
  useEffect(() => { fetchVersion() }, [fetchVersion])

  const congelado = version?.status === 'congelado'

  const tabs: { id: Tab; label: string; icon: typeof ListTree }[] = [
    { id: 'orcamento', label: 'Orçamento', icon: ListTree },
    { id: 'alteracoes', label: 'Alterações & extras', icon: FileDiff },
    { id: 'contingencia', label: 'Contingência', icon: ShieldAlert },
    { id: 'suprimentos', label: 'Suprimentos', icon: ShoppingCart },
    { id: 'contratos', label: 'Contratos', icon: FileSignature },
  ]

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="px-4 py-5 max-w-3xl mx-auto">
        <Link href="/obras" className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 mb-3">
          <ArrowLeft size={15} /> Obras
        </Link>

        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-gray-900 truncate">{obra.nome}</h1>
            <p className="text-sm text-gray-400">
              {obra.cidade ? `${obra.cidade}${obra.uf ? ` — ${obra.uf}` : ''} · ` : ''}
              {STATUS_OBRA[obra.status] ?? obra.status}
            </p>
          </div>
          {congelado && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-100 border border-amber-200 rounded-full px-2.5 py-1 shrink-0">
              <Lock size={12} /> Orçamento congelado
            </span>
          )}
        </div>

        {/* Abas — sem rolagem horizontal, quebram em telas estreitas */}
        <div className="flex flex-wrap gap-1.5 mb-4">
          {tabs.map(t => {
            const Icon = t.icon
            const active = tab === t.id
            return (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 text-xs font-medium rounded-lg px-3 py-2 border transition-colors ${
                  active ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-gray-600 border-gray-200 hover:border-amber-300'
                }`}>
                <Icon size={14} /> {t.label}
              </button>
            )
          })}
        </div>

        {loadingV ? (
          <p className="text-sm text-gray-400 py-8 text-center">Carregando…</p>
        ) : tab === 'orcamento' ? (
          <OrcamentoTab projectId={obra.id} canEdit={canEdit} version={version} congelado={congelado} onVersionChange={fetchVersion} />
        ) : tab === 'alteracoes' ? (
          <AlteracoesTab projectId={obra.id} canEdit={canEdit} isAdmin={isAdmin} />
        ) : tab === 'contingencia' ? (
          <ContingenciaTab projectId={obra.id} canEdit={canEdit} isAdmin={isAdmin} />
        ) : tab === 'suprimentos' ? (
          <SuprimentosTab projectId={obra.id} canEdit={canEdit} isAdmin={isAdmin} />
        ) : (
          <ContratosTab projectId={obra.id} canEdit={canEdit} isAdmin={isAdmin} />
        )}
      </div>
    </div>
  )
}
