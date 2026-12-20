import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RunManager, type RunManagerDeps } from '../../src/main/runManager'
import type { ToolAdapter, TurnRequest, TurnResult } from '../../src/main/tools/types'
import {
  DEFAULT_SETTINGS,
  type AgentId,
  type RunConfig,
  type RunEvent,
  type RunRecord,
  type ToolStatus
} from '../../src/shared/types'

const okStatus: ToolStatus = { installed: true, signedIn: true, path: '/bin/x' }

function adapter(
  id: AgentId,
  fn: (req: TurnRequest) => Promise<TurnResult>
): ToolAdapter & { reqs: TurnRequest[] } {
  const reqs: TurnRequest[] = []
  return { id, reqs, runTurn: (req) => (reqs.push(req), fn(req)) }
}

function deps(over: Partial<RunManagerDeps> = {}) {
  const saved: RunRecord[] = []
  const sent: { runId: string; event: RunEvent }[] = []
  const claude = adapter('claude', async () => ({ ok: true, text: 'ANSWER' }))
  const codex = adapter('codex', async () => ({ ok: true, text: 'VERDICT: APPROVED' }))
  const d: RunManagerDeps = {
    history: {
      save: async (r) => void saved.push(structuredClone(r)),
      list: async () => [],
      get: async () => undefined,
      remove: async () => {}
    },
    settings: async () => ({
      ...DEFAULT_SETTINGS,
      claudeExtraArgs: '--effort "very high"',
      codexExtraArgs: ''
    }),
    adapters: { claude, codex },
    getStatuses: async () => ({ claude: okStatus, codex: okStatus }),
    startTracking: async () => ({ changes: async () => 'DIFF' }),
    send: (e) => sent.push(e),
    ...over
  }
  return { d, saved, sent, claude, codex }
}

const config: RunConfig = { task: 'T', mode: 'discussion', lead: 'claude', maxRounds: 3 }
const waitFinished = (sent: { event: RunEvent }[]): Promise<RunRecord> =>
  new Promise((resolve) => {
    const tick = (): void => {
      const f = sent.find((s) => s.event.type === 'finished')
      if (f && f.event.type === 'finished') resolve(f.event.record)
      else setTimeout(tick, 5)
    }
    tick()
  })

describe('RunManager', () => {
  it('runs, forwards events with the run id, and saves at start, each turn and finish', async () => {
    const { d, saved, sent, claude } = deps()
    const m = new RunManager(d)
    const id = await m.start(config)
    await m.waitForIdle()
    expect(sent.every((s) => s.runId === id)).toBe(true)
    expect((await waitFinished(sent)).status).toBe('done')
    expect(saved.map((r) => r.turns.length)).toEqual([0, 1, 2, 2])
    expect(saved.at(-1)?.status).toBe('done')
    expect(claude.reqs[0].extraArgs).toEqual(['--effort', 'very high'])
    expect(claude.reqs[0].binary).toBe('/bin/x')
    expect(claude.reqs[0].timeoutMs).toBe(10 * 60000)
    expect(m.isRunning()).toBe(false)
  })
  it('refuses a second run while one is running', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const { d } = deps({
      adapters: {
        claude: adapter('claude', async () => (await gate, { ok: true, text: 'A' })),
        codex: adapter('codex', async () => ({ ok: true, text: 'VERDICT: APPROVED' }))
      }
    })
    const m = new RunManager(d)
    await m.start(config)
    await expect(m.start(config)).rejects.toThrow('A task is already running')
    release()
    await m.waitForIdle()
  })
  it('fails fast when a CLI is missing or signed out', async () => {
    const { d, claude } = deps({
      getStatuses: async () => ({ claude: okStatus, codex: { installed: false, signedIn: false } })
    })
    await expect(new RunManager(d).start(config)).rejects.toThrow(/ChatGPT.*not installed/i)
    const { d: d2 } = deps({
      getStatuses: async () => ({ claude: { installed: true, signedIn: false }, codex: okStatus })
    })
    await expect(new RunManager(d2).start(config)).rejects.toThrow(/Claude.*not signed in/i)
    expect(claude.reqs).toHaveLength(0)
  })
  it('rejects empty tasks and folder mode without a folder', async () => {
    const { d } = deps()
    await expect(new RunManager(d).start({ ...config, task: '  ' })).rejects.toThrow(/task/i)
    await expect(new RunManager(d).start({ ...config, mode: 'folder' })).rejects.toThrow(/folder/i)
  })
  it('folder mode starts tracking the folder', async () => {
    const tracked: string[] = []
    const { d, codex } = deps({
      startTracking: async (f) => (tracked.push(f), { changes: async () => 'DIFF' })
    })
    const m = new RunManager(d)
    const folder = mkdtempSync(join(tmpdir(), 'rm-'))
    await m.start({ ...config, mode: 'folder', folder })
    await m.waitForIdle()
    expect(tracked).toEqual([folder])
    expect(codex.reqs[0].prompt).toContain('DIFF')
  })
  it('stop aborts and the saved record is stopped', async () => {
    const slow = adapter(
      'claude',
      (req) =>
        new Promise((resolve) =>
          req.signal.addEventListener('abort', () =>
            resolve({
              ok: false,
              error: { kind: 'stopped', message: 'Stopped' },
              partialText: 'par'
            })
          )
        )
    )
    const { d, saved } = deps({
      adapters: { claude: slow, codex: adapter('codex', async () => ({ ok: true, text: '' })) }
    })
    const m = new RunManager(d)
    const id = await m.start(config)
    await new Promise((r) => setTimeout(r, 20))
    m.stop('other-id')
    expect(m.isRunning()).toBe(true)
    m.stop(id)
    await m.waitForIdle()
    expect(saved.at(-1)?.status).toBe('stopped')
    expect(saved.at(-1)?.turns[0].text).toBe('par')
  })
  it('stopAll aborts and waits for the final save', async () => {
    const slow = adapter(
      'claude',
      (req) =>
        new Promise((resolve) =>
          req.signal.addEventListener('abort', () =>
            resolve({ ok: false, error: { kind: 'stopped', message: 'Stopped' }, partialText: '' })
          )
        )
    )
    const { d, saved } = deps({
      adapters: { claude: slow, codex: adapter('codex', async () => ({ ok: true, text: '' })) }
    })
    const m = new RunManager(d)
    await m.start(config)
    await new Promise((r) => setTimeout(r, 20))
    await m.stopAll()
    expect(saved.at(-1)?.status).toBe('stopped')
    expect(m.isRunning()).toBe(false)
  })
  it('sends finished only after the final record is saved', async () => {
    const order: string[] = []
    const { d } = deps()
    const slowSave = d.history.save
    d.history.save = async (r) => {
      await new Promise((res) => setTimeout(res, 20))
      order.push(`save:${r.status}`)
      return slowSave(r)
    }
    d.send = (e) => {
      if (e.event.type === 'finished') order.push('finished')
    }
    const m = new RunManager(d)
    await m.start(config)
    await m.waitForIdle()
    expect(order.at(-1)).toBe('finished')
    expect(order.at(-2)).toBe('save:done')
  })
  it('is idle by the time finished is sent, so a new run can start right away', async () => {
    const { d } = deps()
    let m!: RunManager
    let restarted: Promise<string> | undefined
    d.send = (e) => {
      if (e.event.type === 'finished' && !restarted) restarted = m.start(config)
    }
    m = new RunManager(d)
    await m.start(config)
    await m.waitForIdle()
    await expect(restarted).resolves.toBeTypeOf('string')
    await m.waitForIdle()
  })
  it('refuses unsafe extra options before starting', async () => {
    const { d, claude } = deps({
      settings: async () => ({
        ...DEFAULT_SETTINGS,
        claudeExtraArgs: '--dangerously-skip-permissions',
        codexExtraArgs: ''
      })
    })
    await expect(new RunManager(d).start(config)).rejects.toThrow(
      /Claude.*--dangerously-skip-permissions/
    )
    expect(claude.reqs).toHaveLength(0)
  })
  it('folder mode refuses a folder that does not exist or is a file', async () => {
    const { d } = deps()
    await expect(
      new RunManager(d).start({ ...config, mode: 'folder', folder: '/no/such/folder' })
    ).rejects.toThrow(/folder.*(not found|doesn't exist)/i)
    await expect(
      new RunManager(d).start({ ...config, mode: 'folder', folder: __filename })
    ).rejects.toThrow(/not a folder/i)
    await expect(
      new RunManager(d).start({ ...config, mode: 'folder', folder: 'relative/dir' })
    ).rejects.toThrow(/full path/i)
  })
})
