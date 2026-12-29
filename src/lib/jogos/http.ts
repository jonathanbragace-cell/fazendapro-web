import { NextResponse } from 'next/server'
import { ErroSala } from './salas'

const SEM_CACHE = { 'Cache-Control': 'no-store' }

export const ok = (corpo: unknown, status = 200) =>
  NextResponse.json(corpo, { status, headers: SEM_CACHE })

export function falha(e: unknown) {
  if (e instanceof ErroSala) return ok({ erro: e.message, motivo: e.motivo }, e.status)
  console.error('[jogos]', e)
  return ok({ erro: 'Algo deu errado. Tente de novo.' }, 500)
}

/** Corpo JSON pequeno (as jogadas têm poucos bytes). */
export async function lerCorpo(req: Request): Promise<Record<string, unknown>> {
  const txt = await req.text()
  if (txt.length > 2048) throw new ErroSala(413, 'Pedido grande demais.')
  try {
    const x = JSON.parse(txt || '{}')
    if (x && typeof x === 'object' && !Array.isArray(x)) return x
  } catch {}
  throw new ErroSala(400, 'Pedido inválido.')
}
