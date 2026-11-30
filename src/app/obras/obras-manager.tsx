'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Plus, MapPin, HardHat, ChevronRight, ArrowLeft } from 'lucide-react'
import { STATUS_OBRA } from '@/lib/obras'

type Obra = { id: string; nome: string; cidade?: string | null; uf?: string | null; status: string }

export function ObrasManager({ obras, isAdmin }: { obras: Obra[]; isAdmin: boolean }) {
  const supabase = createClient()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')
  const [form, setForm] = useState({ nome: '', cidade: '', uf: '' })

  function setF(k: string, v: string) { setForm(prev => ({ ...prev, [k]: v })) }

  async function handleSave() {
    if (!form.nome.trim()) return
    setSaving(true); setErro('')
    const { error } = await supabase.schema('obras').from('projects').insert({
      nome: form.nome.trim(),
      cidade: form.cidade.trim() || null,
      uf: form.uf.trim().toUpperCase() || null,
    })
    if (error) { setErro(error.message); setSaving(false); return }
    setSaving(false); setOpen(false); setForm({ nome: '', cidade: '', uf: '' })
    router.refresh()
  }

  return (
    <>
      <Link href="/modulos" className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 mb-3">
        <ArrowLeft size={15} /> Módulos
      </Link>

      <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <p className="text-sm font-semibold text-gray-700">Minhas obras</p>
          {isAdmin && (
            <Button onClick={() => setOpen(true)} size="sm" className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 text-xs">
              <Plus size={14} /> Nova obra
            </Button>
          )}
        </div>

        {obras.length === 0 ? (
          <div className="text-center py-8">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 flex items-center justify-center mx-auto mb-3">
              <HardHat size={22} className="text-amber-600" />
            </div>
            <p className="text-gray-400 text-sm mb-3">Nenhuma obra cadastrada ainda.</p>
            {isAdmin && (
              <Button onClick={() => setOpen(true)} className="bg-amber-600 hover:bg-amber-700 text-white gap-2">
                <Plus size={16} /> Cadastrar primeira obra
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {obras.map(o => (
              <Link key={o.id} href={`/obras/${o.id}`}
                className="flex items-center justify-between bg-amber-50 border border-amber-100 rounded-lg px-4 py-3 hover:border-amber-300 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 bg-amber-600 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0">
                    {o.nome.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900 text-sm truncate">{o.nome}</p>
                    <p className="text-xs text-gray-500 flex items-center gap-1 truncate">
                      {o.cidade ? <><MapPin size={10} className="shrink-0" />{o.cidade}{o.uf ? ` — ${o.uf}` : ''}</> : 'Sem localização'}
                      {' · '}{STATUS_OBRA[o.status] ?? o.status}
                    </p>
                  </div>
                </div>
                <ChevronRight size={18} className="text-amber-400 shrink-0" />
              </Link>
            ))}
          </div>
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Nova obra</DialogTitle></DialogHeader>
          <div className="space-y-4 pt-2">
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Nome da obra *</label>
              <Input placeholder="Ex: Residência Alphaville" value={form.nome} onChange={e => setF('nome', e.target.value)} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="text-sm font-medium text-gray-700 block mb-1">Cidade</label>
                <Input autoComplete="address-level2" placeholder="Ex: Fortaleza" value={form.cidade} onChange={e => setF('cidade', e.target.value)} />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">UF</label>
                <Input autoComplete="address-level1" placeholder="CE" value={form.uf} onChange={e => setF('uf', e.target.value)} maxLength={2} />
              </div>
            </div>
            {erro && <p className="text-red-500 text-xs">{erro}</p>}
            <div className="flex gap-3 pt-2">
              <Button variant="outline" className="flex-1" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button className="flex-1 bg-amber-600 hover:bg-amber-700 text-white" onClick={handleSave} disabled={saving}>
                {saving ? 'Salvando...' : 'Salvar'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
