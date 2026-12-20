import type { AgentId, RunConfig, RunEvent, RunRecord, Turn } from '../../shared/types'
import { clampRounds } from '../../shared/types'
import type { ToolAdapter, TurnResult } from '../tools/types'
import type { ChangeTracker } from '../workspace/changes'
import { leadDraftPrompt, leadRevisePrompt, reviewPrompt } from './prompts'
import { parseVerdict } from './verdict'

export interface RunCollaborationOptions {
  config: RunConfig
  id: string
  adapters: Record<AgentId, ToolAdapter>
  binaries: Record<AgentId, string>
  extraArgs: Record<AgentId, string[]>
  timeoutMs: number
  tracker?: ChangeTracker
  signal: AbortSignal
  onEvent(e: RunEvent): void
  /** Called with a copy of the record at start and after every turn, for saving progress. */
  onRecord?(record: RunRecord): void
  now?: () => string
}

export async function runCollaboration(opts: RunCollaborationOptions): Promise<RunRecord> {
  const now = opts.now ?? (() => new Date().toISOString())
  const { config } = opts
  const lead = config.lead
  const reviewer: AgentId = lead === 'claude' ? 'codex' : 'claude'
  const maxRounds = clampRounds(config.maxRounds)
  const record: RunRecord = {
    ...config,
    maxRounds,
    id: opts.id,
    createdAt: now(),
    reviewer,
    status: 'running',
    turns: []
  }
  const snapshot = (): void => opts.onRecord?.(structuredClone(record))
  snapshot()

  const finish = (): RunRecord => {
    opts.onEvent({ type: 'finished', record: structuredClone(record) })
    return record
  }

  /** Runs one turn; returns its text, or undefined after marking the run failed/stopped. */
  const turn = async (
    round: number,
    agent: AgentId,
    role: Turn['role'],
    prompt: string
  ): Promise<string | undefined> => {
    const t: Turn = { round, agent, role, text: '', startedAt: now() }
    opts.onEvent({ type: 'turn_start', round, agent, role })
    const res: TurnResult = await opts.adapters[agent]
      .runTurn({
        prompt,
        role,
        mode: config.mode,
        folder: config.folder,
        binary: opts.binaries[agent],
        extraArgs: opts.extraArgs[agent],
        timeoutMs: opts.timeoutMs,
        signal: opts.signal,
        onText: (chunk) => opts.onEvent({ type: 'text', round, agent, role, chunk })
      })
      .catch((err: unknown) => ({
        ok: false as const,
        error: {
          kind: 'crashed' as const,
          message: err instanceof Error ? err.message : String(err)
        },
        partialText: ''
      }))
    t.endedAt = now()
    if (res.ok) {
      t.text = res.text
      if (role === 'reviewer') t.verdict = parseVerdict(res.text)
    } else {
      t.text = res.partialText
      record.status = res.error.kind === 'stopped' ? 'stopped' : 'failed'
      record.error = { ...res.error, agent }
    }
    record.turns.push(t)
    opts.onEvent({ type: 'turn_end', turn: structuredClone(t) })
    snapshot()
    return res.ok ? res.text : undefined
  }

  let answer = ''
  let review = ''
  for (let round = 1; round <= maxRounds; round++) {
    const prompt =
      round === 1
        ? leadDraftPrompt(config.task, config.mode)
        : leadRevisePrompt(config.task, config.mode, answer, review)
    const leadText = await turn(round, lead, 'lead', prompt)
    if (leadText === undefined) return finish()
    answer = leadText

    const changes =
      config.mode === 'folder' && opts.tracker
        ? await opts.tracker
            .changes()
            .catch(
              (err: unknown) =>
                `(could not read the file changes: ${err instanceof Error ? err.message : String(err)})`
            )
        : undefined
    const reviewText = await turn(
      round,
      reviewer,
      'reviewer',
      reviewPrompt(config.task, config.mode, answer, changes)
    )
    if (reviewText === undefined) return finish()
    review = reviewText

    if (parseVerdict(review) === 'APPROVED') {
      record.status = 'done'
      record.final = { answer, approved: true, rounds: round }
      return finish()
    }
  }
  record.status = 'done'
  record.final = { answer, approved: false, rounds: maxRounds, openObjections: review }
  return finish()
}
