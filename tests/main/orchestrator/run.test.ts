import { describe, expect, it } from 'vitest'
import { runCollaboration } from '../../../src/main/orchestrator/run'
import type { ToolAdapter, TurnRequest, TurnResult } from '../../../src/main/tools/types'
import type { AgentId, RunConfig, RunEvent } from '../../../src/shared/types'

type Script = (req: TurnRequest) => TurnResult | Promise<TurnResult>

function fake(id: AgentId, script: Script[]): ToolAdapter & { reqs: TurnRequest[] } {
  const reqs: TurnRequest[] = []
  return {
    id,
    reqs,
    async runTurn(req) {
      reqs.push(req)
      const step = script[reqs.length - 1]
      if (!step) throw new Error(`${id} called too often`)
      const res = await step(req)
      if (res.ok) req.onText(res.text)
      return res
    }
  }
}
const ok =
  (text: string): Script =>
  () => ({ ok: true, text })

function setup(
  claude: Script[],
  codex: Script[],
  over: Partial<RunConfig> = {},
  extra: Record<string, unknown> = {}
) {
  const adapters = { claude: fake('claude', claude), codex: fake('codex', codex) }
  const events: RunEvent[] = []
  const config: RunConfig = {
    task: 'TASK',
    mode: 'discussion',
    lead: 'claude',
    maxRounds: 3,
    ...over
  }
  const run = runCollaboration({
    config,
    id: 'run-1',
    adapters,
    binaries: { claude: '/bin/claude', codex: '/bin/codex' },
    extraArgs: { claude: ['--x'], codex: [] },
    timeoutMs: 1000,
    signal: new AbortController().signal,
    onEvent: (e) => events.push(e),
    now: () => '2026-12-20T00:00:00.000Z',
    ...extra
  })
  return { adapters, events, run }
}

describe('runCollaboration', () => {
  it('approved in round 1', async () => {
    const { run, adapters } = setup([ok('ANSWER')], [ok('fine\nVERDICT: APPROVED')])
    const rec = await run
    expect(rec.turns).toHaveLength(2)
    expect(rec.final).toEqual({ answer: 'ANSWER', approved: true, rounds: 1 })
    expect(rec.status).toBe('done')
    expect(rec.reviewer).toBe('codex')
    expect(adapters.claude.reqs[0]).toMatchObject({
      role: 'lead',
      binary: '/bin/claude',
      extraArgs: ['--x'],
      mode: 'discussion'
    })
    expect(adapters.codex.reqs[0]).toMatchObject({ role: 'reviewer', binary: '/bin/codex' })
    expect(adapters.codex.reqs[0].prompt).toContain('ANSWER')
    expect(rec.turns[1].verdict).toBe('APPROVED')
  })
  it('changes needed then approved', async () => {
    const { run, adapters } = setup(
      [ok('V1'), ok('V2')],
      [ok('fix X\nVERDICT: CHANGES NEEDED'), ok('VERDICT: APPROVED')]
    )
    const rec = await run
    expect(rec.turns).toHaveLength(4)
    expect(adapters.claude.reqs[1].prompt).toMatch(/V1[\s\S]*fix X/)
    expect(rec.final).toEqual({ answer: 'V2', approved: true, rounds: 2 })
  })
  it('never approved hits the cap', async () => {
    const nope = ok('still bad\nVERDICT: CHANGES NEEDED')
    const { run } = setup(
      [ok('A1'), ok('A2'), ok('A3')],
      [nope, nope, ok('last objections\nVERDICT: CHANGES NEEDED')]
    )
    const rec = await run
    expect(rec.turns).toHaveLength(6)
    expect(rec.final).toEqual({
      answer: 'A3',
      approved: false,
      rounds: 3,
      openObjections: 'last objections\nVERDICT: CHANGES NEEDED'
    })
  })
  it('maxRounds 1 means exactly two turns; out-of-range values are clamped', async () => {
    const nope = ok('VERDICT: CHANGES NEEDED')
    expect((await setup([ok('A')], [nope], { maxRounds: 1 }).run).turns).toHaveLength(2)
    expect((await setup([ok('A')], [nope], { maxRounds: 0 }).run).turns).toHaveLength(2)
    const many = Array.from({ length: 5 }, () => ok('A'))
    const reviews = Array.from({ length: 5 }, () => nope)
    expect((await setup(many, reviews, { maxRounds: 99 }).run).turns).toHaveLength(10)
  })
  it('swapping the lead swaps roles', async () => {
    const { run, adapters } = setup([ok('VERDICT: APPROVED')], [ok('ANSWER')], { lead: 'codex' })
    const rec = await run
    expect(rec.reviewer).toBe('claude')
    expect(adapters.codex.reqs[0].role).toBe('lead')
    expect(adapters.claude.reqs[0].role).toBe('reviewer')
  })
  it('folder mode gives the reviewer the changes after each lead turn', async () => {
    let n = 0
    const tracker = { changes: async () => `DIFF-${++n}` }
    const { run, adapters } = setup(
      [ok('A1'), ok('A2')],
      [ok('VERDICT: CHANGES NEEDED'), ok('VERDICT: APPROVED')],
      { mode: 'folder', folder: '/w' },
      { tracker }
    )
    await run
    expect(adapters.codex.reqs[0].prompt).toContain('DIFF-1')
    expect(adapters.codex.reqs[1].prompt).toContain('DIFF-2')
    expect(adapters.claude.reqs[0]).toMatchObject({ mode: 'folder', folder: '/w' })
  })
  it('discussion mode does not use the tracker', async () => {
    let used = false
    const tracker = { changes: async () => ((used = true), 'D') }
    await setup([ok('A')], [ok('VERDICT: APPROVED')], {}, { tracker }).run
    expect(used).toBe(false)
  })
  it('a usage limit mid-run fails the run and keeps the turns so far', async () => {
    const { run } = setup(
      [
        ok('A1'),
        () => ({ ok: false, error: { kind: 'usage_limit', message: 'limit' }, partialText: 'half' })
      ],
      [ok('VERDICT: CHANGES NEEDED')]
    )
    const rec = await run
    expect(rec.status).toBe('failed')
    expect(rec.error).toEqual({ kind: 'usage_limit', message: 'limit', agent: 'claude' })
    expect(rec.turns.map((t) => t.text)).toEqual(['A1', 'VERDICT: CHANGES NEEDED', 'half'])
    expect(rec.final).toBeUndefined()
  })
  it('stop during the reviewer turn', async () => {
    const { run } = setup(
      [ok('A1')],
      [() => ({ ok: false, error: { kind: 'stopped', message: 'Stopped' }, partialText: '' })]
    )
    const rec = await run
    expect(rec.status).toBe('stopped')
    expect(rec.error?.kind).toBe('stopped')
    expect(rec.turns[0].text).toBe('A1')
  })
  it('emits start, text, end per turn and one finished event', async () => {
    const { run, events } = setup([ok('A')], [ok('VERDICT: APPROVED')])
    const rec = await run
    expect(events.map((e) => e.type)).toEqual([
      'turn_start',
      'text',
      'turn_end',
      'turn_start',
      'text',
      'turn_end',
      'finished'
    ])
    expect(events[1]).toEqual({ type: 'text', round: 1, agent: 'claude', role: 'lead', chunk: 'A' })
    expect(events[6]).toEqual({ type: 'finished', record: rec })
  })
  it('reports a snapshot of the record at start and after each turn', async () => {
    const snaps: number[] = []
    await setup(
      [ok('A')],
      [ok('VERDICT: APPROVED')],
      {},
      { onRecord: (r: { turns: unknown[] }) => snaps.push(r.turns.length) }
    ).run
    expect(snaps).toEqual([0, 1, 2])
  })
  it('an adapter that throws ends the run as failed/crashed instead of rejecting', async () => {
    const rec = await setup(
      [
        () => {
          throw new Error('mkdtemp failed')
        }
      ],
      []
    ).run
    expect(rec.status).toBe('failed')
    expect(rec.error).toMatchObject({ kind: 'crashed', message: 'mkdtemp failed', agent: 'claude' })
  })
  it('a tracker error is passed to the reviewer as a note, not a crash', async () => {
    const tracker = {
      changes: async () => {
        throw new Error('EACCES')
      }
    }
    const { run, adapters } = setup(
      [ok('A')],
      [ok('VERDICT: APPROVED')],
      { mode: 'folder', folder: '/w' },
      { tracker }
    )
    expect((await run).status).toBe('done')
    expect(adapters.codex.reqs[0].prompt).toContain('could not read the file changes: EACCES')
  })
})
