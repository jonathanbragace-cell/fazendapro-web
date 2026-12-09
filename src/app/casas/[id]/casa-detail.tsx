'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ArrowLeft, Plus, ChevronDown, ChevronUp, Paperclip, Loader2, Camera, Calendar, Users } from 'lucide-react'
import {
  brl, perc, m2, anos, parseNum, dataBR,
  SITUACAO, SITUACAO_COR,
  STATUS_ETAPA, STATUS_ETAPA_COR,
  TIPO_LANCAMENTO, REGIME, PERIODO,
} from '@/lib/casas'
import type { CasaTotais, EtapaTotais, Lancamento, DiaResumo } from './page'

const STATUS_OPCOES = ['nao_iniciada', 'em_andamento', 'concluida']

export default function CasaDetail({
  totais,
  etapas,
  lancamentos,
  dias,
}: {
  totais: CasaTotais
  etapas: EtapaTotais[]
  lancamentos: Lancamento[]
  dias: DiaResumo[]
}) {
  const router = useRouter()
  const supabase = createClient()

  const [expandida, setExpandida] = useState<number | null>(null)
  const [statusSalvando, setStatusSalvando] = useState<number | null>(null)
  const [erroPagina, setErroPagina] = useState('')

  // Dialog de lançamento
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')
  const [form, setForm] = useState({
    etapa_numero: etapas[0]?.etapa_numero ?? 1,
    tipo: 'material',
    descricao: '',
    valor: '',
    trabalhador_nome: '',
    mao_obra_regime: 'diaria',
    dias: '',
  })
  const [recibo, setRecibo] = useState<File | null>(null)

  // Visualização de recibo (URL assinada sob demanda)
  const [reciboAbrindo, setReciboAbrindo] = useState<string | null>(null)

  const KPIS: { label: string; valor: string; destaque?: boolean }[] = [
    { label: 'Custo total', valor: brl(totais.custo_total), destaque: true },
    { label: 'Custo por m²', valor: totais.custo_por_m2 != null ? brl(totais.custo_por_m2) : '—' },
    { label: 'Mão de obra', valor: perc(totais.perc_mao_obra) },
    { label: 'Preço mínimo de venda', valor: brl(totais.preco_minimo_venda), destaque: true },
    { label: 'Retorno do aluguel', valor: totais.retorno_aluguel_perc_mes != null ? `${perc(totais.retorno_aluguel_perc_mes)} ao mês` : '—' },
    { label: 'Anos para pagar', valor: anos(totais.anos_para_pagar) },
  ]

  const lancPorEtapa = (n: number) => lancamentos.filter((l) => l.etapa_numero === n)
  const nomeEtapa = (n: number | null) =>
    n == null ? null : etapas.find((e) => e.etapa_numero === n)?.etapa_nome ?? `Etapa ${n}`

  async function mudarStatus(etapaNumero: number, novo: string) {
    setStatusSalvando(etapaNumero)
    setErroPagina('')
    const { error } = await supabase
      .schema('obras')
      .from('casa_etapas')
      .update({ status: novo })
      .eq('casa_id', totais.id)
      .eq('etapa_numero', etapaNumero)
    setStatusSalvando(null)
    if (error) {
      setErroPagina(error.message)
      return
    }
    router.refresh()
  }

  function abrirLancamento(etapaNumero?: number) {
    setForm({
      etapa_numero: etapaNumero ?? etapas[0]?.etapa_numero ?? 1,
      tipo: 'material',
      descricao: '',
      valor: '',
      trabalhador_nome: '',
      mao_obra_regime: 'diaria',
      dias: '',
    })
    setRecibo(null)
    setErro('')
    setOpen(true)
  }

  async function salvarLancamento() {
    if (parseNum(form.valor) <= 0) {
      setErro('Informe um valor maior que zero.')
      return
    }
    if (!recibo) {
      setErro('A foto do comprovante é obrigatória.')
      return
    }
    if (form.tipo === 'mao_obra') {
      if (!form.trabalhador_nome.trim()) {
        setErro('Informe o nome do pedreiro/servente.')
        return
      }
      if (form.mao_obra_regime === 'diaria' && !form.dias.trim()) {
        setErro('Informe o número de dias.')
        return
      }
    }
    setSaving(true)
    setErro('')

    // Upload do recibo (opcional) no bucket privado "casas"
    let recibo_path: string | null = null
    if (recibo) {
      const ext = recibo.name.includes('.') ? recibo.name.split('.').pop() : 'jpg'
      const path = `${totais.id}/${crypto.randomUUID()}.${ext}`
      const up = await supabase.storage.from('casas').upload(path, recibo, { upsert: false })
      if (up.error) {
        setSaving(false)
        setErro(`Erro ao enviar o recibo: ${up.error.message}`)
        return
      }
      recibo_path = up.data.path
    }

    const ehMaoObra = form.tipo === 'mao_obra'
    const { error } = await supabase
      .schema('obras')
      .from('lancamentos')
      .insert({
        casa_id: totais.id,
        etapa_numero: form.etapa_numero,
        tipo: form.tipo,
        descricao: form.descricao.trim() || null,
        valor: parseNum(form.valor),
        recibo_path,
        trabalhador_nome: ehMaoObra ? form.trabalhador_nome.trim() : null,
        mao_obra_regime: ehMaoObra ? form.mao_obra_regime : null,
        dias: ehMaoObra && form.mao_obra_regime === 'diaria' ? parseInt(form.dias, 10) : null,
      })
    setSaving(false)
    if (error) {
      setErro(error.message)
      return
    }
    setOpen(false)
    router.refresh()
  }

  async function verRecibo(path: string) {
    setReciboAbrindo(path)
    const { data, error } = await supabase.storage.from('casas').createSignedUrl(path, 120)
    setReciboAbrindo(null)
    if (error || !data) {
      setErroPagina(error?.message ?? 'Não foi possível abrir o recibo.')
      return
    }
    window.open(data.signedUrl, '_blank', 'noopener')
  }

  return (
    <div>
      <Link href="/casas" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800 mb-3">
        <ArrowLeft size={16} /> Voltar
      </Link>

      <div className="flex items-start justify-between gap-2 mb-4">
        <h1 className="text-xl font-bold text-gray-900 leading-tight">{totais.nome}</h1>
        <span className={`shrink-0 text-[11px] font-medium px-2 py-0.5 rounded-full ${SITUACAO_COR[totais.situacao] ?? 'bg-gray-100 text-gray-600'}`}>
          {SITUACAO[totais.situacao] ?? totais.situacao}
        </span>
      </div>

      {erroPagina && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {erroPagina}
        </div>
      )}

      {/* % da obra — destaque */}
      <div className="bg-amber-600 text-white rounded-xl shadow-sm px-4 py-4 mb-5">
        <div className="flex items-end justify-between gap-2">
          <span className="text-sm font-medium text-amber-100">Andamento da obra</span>
          <span className="text-3xl font-bold leading-none">{perc(totais.percentual_obra)}</span>
        </div>
        <div className="mt-3 h-2.5 rounded-full bg-amber-700/60 overflow-hidden">
          <div
            className="h-full bg-white"
            style={{ width: `${Math.min(100, Math.max(0, totais.percentual_obra ?? 0))}%` }}
          />
        </div>
      </div>

      {/* KPIs — um por linha */}
      <div className="bg-white border border-gray-200 rounded-xl shadow-sm divide-y divide-gray-100 mb-5">
        {KPIS.map((k) => (
          <div key={k.label} className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="text-sm text-gray-500">{k.label}</span>
            <span className={`text-sm font-semibold text-right ${k.destaque ? 'text-amber-700' : 'text-gray-900'}`}>
              {k.valor}
            </span>
          </div>
        ))}
        {totais.area_construida != null && (
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="text-sm text-gray-500">Área construída</span>
            <span className="text-sm font-semibold text-gray-900">{m2(totais.area_construida)}</span>
          </div>
        )}
      </div>

      {/* Etapas */}
      <h2 className="text-sm font-semibold text-gray-700 mb-2">Etapas da obra</h2>
      <div className="space-y-3">
        {etapas.map((e) => {
          const aberta = expandida === e.etapa_numero
          const lancs = lancPorEtapa(e.etapa_numero)
          return (
            <div key={e.etapa_numero} className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
              <div className="px-4 pt-3 pb-2">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <p className="font-medium text-gray-900 text-sm leading-tight">
                    <span className="text-gray-400">{e.etapa_numero}.</span> {e.etapa_nome}
                  </p>
                </div>

                <div className="space-y-1 text-sm mb-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-gray-500">Material</span>
                    <span className="text-gray-900">{brl(e.total_material)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-gray-500">Mão de obra</span>
                    <span className="text-gray-900">{brl(e.total_mao_obra)}</span>
                  </div>
                  {e.total_outros > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-gray-500">Outros</span>
                      <span className="text-gray-900">{brl(e.total_outros)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-gray-100">
                    <span className="text-gray-600 font-medium">Total da etapa</span>
                    <span className="font-semibold text-gray-900">{brl(e.total_etapa)}</span>
                  </div>
                </div>

                {/* Status — editável */}
                <div className="flex flex-wrap gap-1.5">
                  {STATUS_OPCOES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={statusSalvando === e.etapa_numero}
                      onClick={() => s !== e.status && mudarStatus(e.etapa_numero, s)}
                      className={`text-[11px] font-medium px-2.5 py-1 rounded-full border transition-colors disabled:opacity-50 ${
                        e.status === s
                          ? STATUS_ETAPA_COR[s] + ' border-transparent'
                          : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      {STATUS_ETAPA[s]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Lançamentos da etapa */}
              <button
                type="button"
                onClick={() => setExpandida(aberta ? null : e.etapa_numero)}
                className="w-full flex items-center justify-between px-4 py-2 text-xs text-gray-500 bg-gray-50 border-t border-gray-100 hover:bg-gray-100"
              >
                <span>{lancs.length} lançamento(s)</span>
                {aberta ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>

              {aberta && (
                <div className="px-4 py-3 border-t border-gray-100 space-y-2">
                  {lancs.length === 0 ? (
                    <p className="text-xs text-gray-400">Nenhum lançamento nesta etapa.</p>
                  ) : (
                    lancs.map((l) => (
                      <div key={l.id} className="text-sm border-b border-gray-50 pb-2 last:border-0 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-gray-900">{TIPO_LANCAMENTO[l.tipo] ?? l.tipo}</span>
                          <span className="font-semibold text-gray-900">{brl(l.valor)}</span>
                        </div>
                        {l.descricao && <p className="text-gray-500 text-xs mt-0.5">{l.descricao}</p>}
                        {l.tipo === 'mao_obra' && l.trabalhador_nome && (
                          <p className="text-gray-500 text-xs mt-0.5">
                            {l.trabalhador_nome} · {REGIME[l.mao_obra_regime ?? ''] ?? l.mao_obra_regime}
                            {l.mao_obra_regime === 'diaria' && l.dias ? ` · ${l.dias} dia(s)` : ''}
                          </p>
                        )}
                        <div className="flex items-center justify-between gap-2 mt-1">
                          <span className="text-gray-400 text-[11px]">
                            {new Date(l.data).toLocaleDateString('pt-BR')}
                          </span>
                          {l.recibo_path && (
                            <button
                              type="button"
                              onClick={() => verRecibo(l.recibo_path!)}
                              disabled={reciboAbrindo === l.recibo_path}
                              className="inline-flex items-center gap-1 text-amber-600 text-xs font-medium hover:text-amber-700 disabled:opacity-50"
                            >
                              {reciboAbrindo === l.recibo_path ? <Loader2 size={12} className="animate-spin" /> : <Paperclip size={12} />}
                              Recibo
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                  <Button
                    variant="outline"
                    className="w-full mt-1 text-amber-700 border-amber-200 hover:bg-amber-50 gap-1.5"
                    onClick={() => abrirLancamento(e.etapa_numero)}
                  >
                    <Plus size={14} /> Lançar gasto nesta etapa
                  </Button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Linha do tempo — fotos e quem trabalhou, por dia */}
      <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-700 mt-6 mb-2">
        <Calendar size={16} className="text-amber-600" /> Linha do tempo
      </h2>
      {dias.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl p-6 text-center">
          <Camera size={28} className="mx-auto text-gray-300 mb-2" />
          <p className="text-gray-500 text-sm">Nenhum registro no diário ainda.</p>
          <Link href="/casas/diario" className="inline-block mt-2 text-amber-600 text-sm font-medium">
            Abrir o diário da obra
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {dias.map((d) => (
            <div key={d.id} className="bg-white border border-gray-200 rounded-xl shadow-sm p-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <p className="font-semibold text-gray-900 text-sm">{dataBR(d.data)}</p>
                {d.responsavel && <span className="text-xs text-gray-500 truncate">{d.responsavel}</span>}
              </div>
              {d.observacao && <p className="text-sm text-gray-600 mb-2">{d.observacao}</p>}

              {d.fotos.length > 0 && (
                <div className="grid grid-cols-3 gap-2 mb-3">
                  {d.fotos.map((f) => (
                    <a
                      key={f.id}
                      href={f.url ?? undefined}
                      target="_blank"
                      rel="noopener"
                      className="block rounded-lg overflow-hidden border border-gray-200"
                    >
                      {f.url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={f.url} alt={f.legenda ?? 'Foto'} className="w-full h-24 object-cover" />
                      ) : (
                        <div className="w-full h-24 bg-gray-100 flex items-center justify-center text-gray-300">
                          <Camera size={18} />
                        </div>
                      )}
                      {(f.etapa_numero != null || f.legenda) && (
                        <div className="px-1.5 py-1 text-[10px] text-gray-600 leading-tight">
                          {f.etapa_numero != null && <span className="text-amber-700 font-medium">{nomeEtapa(f.etapa_numero)}</span>}
                          {f.etapa_numero != null && f.legenda && ' · '}
                          {f.legenda}
                        </div>
                      )}
                    </a>
                  ))}
                </div>
              )}

              {d.trabs.length > 0 && (
                <div className="border-t border-gray-100 pt-2">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-gray-500 mb-1.5">
                    <Users size={13} /> Trabalharam
                  </p>
                  <div className="space-y-1">
                    {d.trabs.map((t) => (
                      <div key={t.id} className="flex items-center justify-between gap-2 text-sm">
                        <span className="text-gray-800 min-w-0 truncate">{t.nome}</span>
                        <span className="text-xs text-gray-500 shrink-0">
                          {nomeEtapa(t.etapa_numero)} · {PERIODO[t.periodo]} · {brl(t.valor)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* FAB */}
      <button
        type="button"
        onClick={() => abrirLancamento()}
        className="fixed bottom-6 right-6 z-30 w-14 h-14 rounded-full bg-amber-600 hover:bg-amber-700 text-white shadow-lg flex items-center justify-center active:scale-95 transition-transform"
        aria-label="Lançar gasto"
      >
        <Plus size={26} />
      </button>

      {/* Dialog de lançamento */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Lançar gasto</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Casa</label>
              <div className="px-3 py-2 rounded-lg bg-gray-50 border border-gray-200 text-sm text-gray-700">{totais.nome}</div>
            </div>

            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Etapa *</label>
              <select
                value={form.etapa_numero}
                onChange={(e) => setForm((p) => ({ ...p, etapa_numero: Number(e.target.value) }))}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                {etapas.map((e) => (
                  <option key={e.etapa_numero} value={e.etapa_numero}>
                    {e.etapa_numero}. {e.etapa_nome}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1.5">Tipo *</label>
              <div className="flex gap-2">
                {(['material', 'mao_obra', 'outros'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, tipo: t }))}
                    className={`flex-1 px-2 py-2 rounded-lg border text-sm transition-colors ${
                      form.tipo === t ? 'bg-amber-50 border-amber-500 text-amber-800 font-medium' : 'border-gray-200 text-gray-600 hover:border-amber-200'
                    }`}
                  >
                    {TIPO_LANCAMENTO[t]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Descrição</label>
              <Input placeholder="Opcional" value={form.descricao}
                onChange={(e) => setForm((p) => ({ ...p, descricao: e.target.value }))} />
            </div>

            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Valor (R$) *</label>
              <Input inputMode="decimal" placeholder="Ex.: 350,00" value={form.valor}
                onChange={(e) => setForm((p) => ({ ...p, valor: e.target.value }))} />
            </div>

            {form.tipo === 'mao_obra' && (
              <div className="space-y-4 rounded-lg bg-amber-50/50 border border-amber-100 p-3">
                <div>
                  <label className="text-sm font-medium text-gray-700 block mb-1">Pedreiro / servente *</label>
                  <Input placeholder="Nome" value={form.trabalhador_nome}
                    onChange={(e) => setForm((p) => ({ ...p, trabalhador_nome: e.target.value }))} />
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-700 block mb-1.5">Regime *</label>
                  <div className="flex gap-2">
                    {(['diaria', 'empreitada'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, mao_obra_regime: r }))}
                        className={`flex-1 px-2 py-2 rounded-lg border text-sm transition-colors ${
                          form.mao_obra_regime === r ? 'bg-amber-100 border-amber-500 text-amber-800 font-medium' : 'border-gray-200 text-gray-600 hover:border-amber-200'
                        }`}
                      >
                        {REGIME[r]}
                      </button>
                    ))}
                  </div>
                </div>
                {form.mao_obra_regime === 'diaria' && (
                  <div>
                    <label className="text-sm font-medium text-gray-700 block mb-1">Nº de dias *</label>
                    <Input inputMode="numeric" placeholder="Ex.: 3" value={form.dias}
                      onChange={(e) => setForm((p) => ({ ...p, dias: e.target.value }))} />
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Foto do comprovante *</label>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => setRecibo(e.target.files?.[0] ?? null)}
                className="block w-full text-sm text-gray-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-amber-100 file:text-amber-700 hover:file:bg-amber-200"
              />
              {recibo ? (
                <p className="text-xs text-gray-500 mt-1 truncate">{recibo.name}</p>
              ) : (
                <p className="text-xs text-gray-400 mt-1">Obrigatória para salvar o lançamento.</p>
              )}
            </div>

            {erro && <p className="text-red-500 text-xs">{erro}</p>}
            <div className="flex gap-3 pt-2">
              <Button variant="outline" className="flex-1" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button className="flex-1 bg-amber-600 hover:bg-amber-700 text-white" onClick={salvarLancamento} disabled={saving || !recibo}>
                {saving ? 'Salvando...' : 'Lançar'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
