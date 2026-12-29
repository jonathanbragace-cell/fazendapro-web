import type { LucideIcon } from 'lucide-react'
import { Tractor, Home, Gamepad2 } from 'lucide-react'

export type ModuloId = 'fazenda' | 'casas' | 'jogos'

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
  jogos: {
    id: 'jogos',
    nome: 'Jogos Educativos',
    descricao: 'Salas com código para jogar à distância, cada um no seu aparelho',
    href: '/jogos',
    icon: Gamepad2,
    cor: 'bg-sky-600',
    corHover: 'hover:border-sky-500',
  },
}

// Ordem de exibição dos módulos
export const MODULO_ORDER: ModuloId[] = ['fazenda', 'casas', 'jogos']

export const MODULO_HREF: Record<ModuloId, string> = {
  fazenda: '/dashboard',
  casas: '/casas',
  jogos: '/jogos',
}
