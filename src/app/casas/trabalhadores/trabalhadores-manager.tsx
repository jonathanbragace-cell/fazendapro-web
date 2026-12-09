'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Plus, Users, Pencil } from 'lucide-react'
import { brl, parseNum } from '@/lib/casas'
import type { Trabalhador } from './page'

type Form = { nome: string; funcao: string; valor_diaria: string; ativo: boolean }

const VAZIO: Form = { nome: '', funcao: '', valor_diaria: '', ativo: true }

export default function TrabalhadoresManager({
  iniciais,
  erroInicial,
}: {
  iniciais: Trabalhador[]
  erroInicial: string | null
}) {
  const router = useRouter()
  const supabase = createClient()

  const [open, setOpen] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState<Form>(VAZIO)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')

  function abrirNovo() {
    setEditId(null)
    setForm(VAZIO)
    setErro('')
    setOpen(true)
  }

  function abrirEdicao(t: Trabalhador) {
    setEditId(t.id)
    setForm({
      nome: t.nome,
      funcao: t.funcao ?? '',
      valor_diaria: String(t.valor_diaria ?? ''),
      ativo: t.ativo,
    })
    setErro('')
    setOpen(true)
  }

  async function salvar() {
    if (!form.nome.trim()) {
      setErro('Informe o nome do trabalhador.')
      return
    }
    setSaving(true)
    setErro('')
    const dados = {
      nome: form.nome.trim(),
      funcao: form.funcao.trim() || null,
      valor_diaria: parseNum(form.valor_diaria),
      ativo: form.ativo,
    }
    const q = editId
      ? supabase.schema('obras').from('trabalhadores').update(dados).eq('id', editId)
      : supabase.schema('obras').from('trabalhadores').insert(dados)
    const { error } = await q
    setSaving(false)
    if (error) {
      setErro(error.message)
      return
    }
    setOpen(false)
    router.refresh()
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Trabalhadores</h1>
          <p className="text-gray-500 text-xs mt-0.5">{iniciais.length} cadastrado(s)</p>
        </div>
        <Button onClick={abrirNovo} className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5">
          <Plus size={16} /> Novo
        </Button>
      </div>

      {erroInicial && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {erroInicial}
        </div>
      )}

      {iniciais.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl p-8 text-center">
          <Users size={32} className="mx-auto text-gray-300 mb-2" />
          <p className="text-gray-500 text-sm">Nenhum trabalhador cadastrado ainda.</p>
          <p className="text-gray-400 text-xs mt-1">Toque em &quot;Novo&quot; para começar.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {iniciais.map((t) => (
            <div
              key={t.id}
              className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900 leading-tight">{t.nome}</p>
                  {t.funcao && <p className="text-gray-500 text-xs mt-0.5">{t.funcao}</p>}
                </div>
                {!t.ativo && (
                  <span className="shrink-0 text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-200 text-gray-600">
                    Inativo
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 mt-3 text-sm">
                <span className="text-gray-500">Diária</span>
                <span className="font-semibold text-gray-900">{brl(t.valor_diaria)}</span>
              </div>
              <button
                type="button"
                onClick={() => abrirEdicao(t)}
                className="mt-3 inline-flex items-center gap-1 text-amber-600 text-xs font-medium hover:text-amber-700"
              >
                <Pencil size={13} /> Editar
              </button>
            </div>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editId ? 'Editar trabalhador' : 'Novo trabalhador'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Nome *</label>
              <Input placeholder="Ex.: José da Silva" value={form.nome}
                onChange={(e) => setForm((p) => ({ ...p, nome: e.target.value }))} />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Função</label>
              <Input placeholder="Ex.: Pedreiro, Servente" value={form.funcao}
                onChange={(e) => setForm((p) => ({ ...p, funcao: e.target.value }))} />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Valor da diária (R$)</label>
              <Input inputMode="decimal" placeholder="Ex.: 120,00" value={form.valor_diaria}
                onChange={(e) => setForm((p) => ({ ...p, valor_diaria: e.target.value }))} />
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={form.ativo}
                onChange={(e) => setForm((p) => ({ ...p, ativo: e.target.checked }))}
                className="w-4 h-4 accent-amber-600"
              />
              Trabalhador ativo
            </label>
            {erro && <p className="text-red-500 text-xs">{erro}</p>}
            <div className="flex gap-3 pt-2">
              <Button variant="outline" className="flex-1" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button className="flex-1 bg-amber-600 hover:bg-amber-700 text-white" onClick={salvar} disabled={saving}>
                {saving ? 'Salvando...' : 'Salvar'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
