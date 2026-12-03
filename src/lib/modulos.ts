import type { LucideIcon } from 'lucide-react'
import { Tractor, Home } from 'lucide-react'

export type ModuloId = 'fazenda' | 'casas'

export interface Modulo {
  id: ModuloId
  nome: string
  descricao: string
  href: string
  icon: LucideIcon
  cor: string       // cor de fundo do ícone (Tailwind)
  corHover: string  // borda no hover do card (Tailwind)
}

export const MODULOS: Record<ModuloId, Modulo> = {
  fazenda: {
    id: 'fazenda',
    nome: 'Fazenda',
    descricao: 'Gestão pecuária — rebanho, pesagem, lotes e financeiro',
    href: '/dashboard',
    icon: Tractor,
    cor: 'bg-green-700',
    corHover: 'hover:border-green-600',
  },
  casas: {
    id: 'casas',
    nome: 'Casas',
    descricao: 'Custo de construção por etapa, aluguel e preço de venda',
    href: '/casas',
    icon: Home,
    cor: 'bg-amber-600',
    corHover: 'hover:border-amber-500',
  },
}

// Ordem de exibição dos módulos
export const MODULO_ORDER: ModuloId[] = ['fazenda', 'casas']

export const MODULO_HREF: Record<ModuloId, string> = {
  fazenda: '/dashboard',
  casas: '/casas',
}
