import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { parse } from 'shell-quote'
import {
  AGENT_LABEL,
  type AgentId,
  type RunConfig,
  type RunEvent,
  type RunRecord,
  type Settings,
  type ToolStatus
} from '../shared/types'
import type { HistoryStore } from './history/store'
import { runCollaboration } from './orchestrator/run'
import { unsafeExtraArgs } from './safety'
import type { ToolAdapter } from './tools/types'
import type { ChangeTracker } from './workspace/changes'

export interface RunManagerDeps {
  history: HistoryStore
  settings(): Promise<Settings>
  adapters: Record<AgentId, ToolAdapter>
  getStatuses(): Promise<Record<AgentId, ToolStatus>>
  startTracking(folder: string): Promise<ChangeTracker>
  send(e: { runId: string; event: RunEvent }): void
}

export function parseExtraArgs(text: string): string[] {
  return parse(text).filter((t): t is string => typeof t === 'string')
}

const AGENTS: AgentId[] = ['claude', 'codex']

async function checkFolder(folder: string): Promise<void> {
  if (!isAbsolute(folder)) throw new Error('Choose the folder again (it needs a full path).')
  const st = await stat(folder).catch(() => undefined)
  if (!st) throw new Error(`The folder ${folder} was not found. Choose it again.`)
  if (!st.isDirectory()) throw new Error(`${folder} is not a folder.`)
}

export class RunManager {
  private current?: { id: string; controller: AbortController; done: Promise<void> }

  constructor(private readonly deps: RunManagerDeps) {}

  isRunning(): boolean {
    return this.current !== undefined
  }

  async start(config: RunConfig): Promise<string> {
    if (this.current) throw new Error('A task is already running')
    if (!config.task?.trim()) throw new Error('Type a task first')
    if (config.mode === 'folder' && !config.folder)
      throw new Error('Choose a folder for folder mode')
    const reserved = {
      id: randomUUID(),
      controller: new AbortController(),
      done: Promise.resolve()
    }
    this.current = reserved // reserve now so a double click can't start two runs
    try {
      if (config.mode === 'folder' && config.folder) await checkFolder(config.folder)
      const settings = await this.deps.settings()
      const extraArgs = {
        claude: parseExtraArgs(settings.claudeExtraArgs),
        codex: parseExtraArgs(settings.codexExtraArgs)
      }
      for (const a of AGENTS) {
        const bad = unsafeExtraArgs(a, extraArgs[a])
        if (bad.length) {
          throw new Error(
            `The extra options for ${AGENT_LABEL[a]} include ${bad.join(', ')}, which would change what it is allowed to do. Remove them in Settings.`
          )
        }
      }
      const statuses = await this.deps.getStatuses()
      const binaries = {} as Record<AgentId, string>
      for (const a of AGENTS) {
        const s = statuses[a]
        if (!s.installed) throw new Error(`${AGENT_LABEL[a]} is not installed`)
        if (!s.signedIn) throw new Error(`${AGENT_LABEL[a]} is not signed in`)
        if (!s.path) throw new Error(`${AGENT_LABEL[a]} is not installed`)
        binaries[a] = s.path
      }
      const tracker =
        config.mode === 'folder' && config.folder
          ? await this.deps.startTracking(config.folder)
          : undefined

      let saves = Promise.resolve()
      const save = (r: RunRecord): void => {
        saves = saves
          .then(() => this.deps.history.save(r))
          .catch((err) => console.error('Saving history failed', err))
      }
      const { id, controller } = reserved
      let finished: RunEvent | undefined
      reserved.done = runCollaboration({
        config,
        id,
        adapters: this.deps.adapters,
        binaries,
        extraArgs,
        timeoutMs: settings.turnTimeoutMin * 60000,
        tracker,
        signal: controller.signal,
        onEvent: (event) => {
          // Hold `finished` back until the final record is on disk, so the history list is current.
          if (event.type === 'finished') finished = event
          else this.deps.send({ runId: id, event })
        },
        onRecord: save
      })
        .then((record) => save(record))
        .catch((err) => console.error('Run failed unexpectedly', err))
        .then(() => saves)
        .finally(() => {
          if (this.current === reserved) this.current = undefined
          if (finished) this.deps.send({ runId: id, event: finished })
        })
      return id
    } catch (err) {
      this.current = undefined
      throw err
    }
  }

  stop(runId: string): void {
    if (this.current?.id === runId) this.current.controller.abort()
  }

  async stopAll(): Promise<void> {
    const c = this.current
    if (!c) return
    c.controller.abort()
    await c.done
  }

  /** Resolves when no run is active (used by tests and on quit). */
  async waitForIdle(): Promise<void> {
    while (this.current) await this.current.done
  }
}
