import SalaEspera from './sala-espera'

export const metadata = { title: 'Sala — Jogos Educativos' }

export default async function SalaCodigoPage({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params
  return <SalaEspera codigo={codigo.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)} />
}
