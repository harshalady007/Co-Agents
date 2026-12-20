import type {
  AgentId,
  RunConfig,
  RunEvent,
  RunRecord,
  RunSummary,
  Settings,
  ToolStatus
} from './types'

/** What the preload script exposes to the window as `window.coAgents`. */
export interface CoAgentsApi {
  getStatus(): Promise<Record<AgentId, ToolStatus>>
  openLogin(agent: AgentId): Promise<{ opened: boolean; manualCommand: string }>
  pickFolder(): Promise<string | null>
  startRun(config: RunConfig): Promise<string>
  stopRun(runId: string): Promise<void>
  onRunEvent(cb: (runId: string, e: RunEvent) => void): () => void
  listHistory(): Promise<RunSummary[]>
  getRun(id: string): Promise<RunRecord | undefined>
  deleteRun(id: string): Promise<void>
  exportRun(id: string): Promise<boolean>
  getSettings(): Promise<Settings>
  saveSettings(s: Settings): Promise<void>
}

export const CHANNELS = {
  status: 'status:get',
  login: 'login:open',
  pickFolder: 'folder:pick',
  start: 'run:start',
  stop: 'run:stop',
  event: 'run:event',
  list: 'history:list',
  get: 'history:get',
  remove: 'history:delete',
  export: 'history:export',
  getSettings: 'settings:get',
  saveSettings: 'settings:save'
} as const
