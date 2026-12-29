// GERADO por scripts/jogos/gerar.mjs. Não edite à mão.
export interface MotorJogo {
  id: string
  MAX: number
  novaPartida(modo: string, nomes: string[], idades: number[]): Record<string, unknown>
  joga(S: Record<string, unknown>, acao: Record<string, unknown>): boolean
}
export default function criaMotor(): MotorJogo
