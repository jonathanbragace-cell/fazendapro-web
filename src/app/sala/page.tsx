import Entrada from './entrada'

export const metadata = { title: 'Entrar numa sala — Jogos Educativos' }

export default async function SalaPage({
  searchParams,
}: {
  searchParams: Promise<{ [k: string]: string | string[] | undefined }>
}) {
  const { c } = await searchParams
  return <Entrada codigoInicial={typeof c === 'string' ? c : ''} />
}
