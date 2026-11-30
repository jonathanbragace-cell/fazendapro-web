import Link from 'next/link'
import { ArrowLeft, HardHat } from 'lucide-react'

export const dynamic = 'force-dynamic'

export default function ObrasHome() {
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-5 text-center">
      <div className="w-16 h-16 rounded-2xl bg-amber-600 flex items-center justify-center mb-4">
        <HardHat size={28} className="text-white" />
      </div>
      <h1 className="text-xl font-bold text-gray-900">Módulo de Obras</h1>
      <p className="text-gray-500 text-sm mt-1 max-w-xs">
        Em construção. As telas de orçamento, compras, medições e financeiro chegam nas
        próximas etapas.
      </p>
      <Link
        href="/modulos"
        className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-green-700 hover:text-green-800"
      >
        <ArrowLeft size={16} /> Voltar aos módulos
      </Link>
    </div>
  )
}
