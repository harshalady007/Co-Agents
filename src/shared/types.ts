export type AgentId = 'claude' | 'codex'
export type Role = 'lead' | 'reviewer'
export type Mode = 'discussion' | 'folder'
export type Verdict = 'APPROVED' | 'CHANGES NEEDED'
export type ToolErrorKind =
  | 'not_installed'
  | 'not_signed_in'
  | 'usage_limit'
  | 'model_unavailable'
  | 'timeout'
  | 'stopped'
  | 'crashed'
export interface ToolError {
  kind: ToolErrorKind
  message: string
}
export interface ToolStatus {
  installed: boolean
  path?: string
  signedIn: boolean
  detail?: string
}
export interface RunConfig {
  task: string
  mode: Mode
  folder?: string
  lead: AgentId
  maxRounds: number
}
export interface Turn {
  round: number
  agent: AgentId
  role: Role
  text: string
  verdict?: Verdict
  startedAt: string
  endedAt?: string
}
export interface FinalResult {
  answer: string
  approved: boolean
  rounds: number
  openObjections?: string
}
export type RunStatus = 'running' | 'done' | 'stopped' | 'failed'
export interface RunRecord extends RunConfig {
  id: string
  createdAt: string
  reviewer: AgentId
  status: RunStatus
  turns: Turn[]
  final?: FinalResult
  error?: ToolError & { agent?: AgentId }
}
export type RunSummary = Pick<RunRecord, 'id' | 'createdAt' | 'task' | 'status' | 'mode'>
export type RunEvent =
  | { type: 'turn_start'; round: number; agent: AgentId; role: Role }
  | { type: 'text'; round: number; agent: AgentId; role: Role; chunk: string }
  | { type: 'turn_end'; turn: Turn }
  | { type: 'finished'; record: RunRecord }
export interface Settings {
  claudePath?: string
  codexPath?: string
  lead: AgentId
  maxRounds: number
  turnTimeoutMin: number
  claudeExtraArgs: string
  codexExtraArgs: string
  folderWarningAcknowledged: boolean
}
export const DEFAULT_SETTINGS: Settings = {
  lead: 'claude',
  maxRounds: 3,
  turnTimeoutMin: 10,
  claudeExtraArgs: '',
  codexExtraArgs: '',
  folderWarningAcknowledged: false
}
export const AGENT_LABEL: Record<AgentId, string> = { claude: 'Claude', codex: 'ChatGPT' }
export const MIN_ROUNDS = 1
export const MAX_ROUNDS = 5
export function clampRounds(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_SETTINGS.maxRounds
  return Math.min(MAX_ROUNDS, Math.max(MIN_ROUNDS, Math.round(n)))
}
