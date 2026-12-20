import type { AgentId, Mode, Role, ToolError } from '../../shared/types'

export interface TurnRequest {
  prompt: string
  role: Role
  mode: Mode
  folder?: string
  binary: string
  extraArgs: string[]
  timeoutMs: number
  signal: AbortSignal
  onText(chunk: string): void
}

export type TurnResult =
  | { ok: true; text: string }
  | { ok: false; error: ToolError; partialText: string }

export interface ToolAdapter {
  id: AgentId
  runTurn(req: TurnRequest): Promise<TurnResult>
}
