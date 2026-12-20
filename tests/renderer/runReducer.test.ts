import { describe, expect, it } from 'vitest'
import { emptyRunView, runReducer } from '../../src/renderer/src/state/runReducer'
import { sampleRecord } from '../helpers/record'

describe('runReducer', () => {
  it('turn_start adds a live turn, text appends, turn_end replaces it', () => {
    let s = runReducer(emptyRunView, {
      type: 'turn_start',
      round: 1,
      agent: 'claude',
      role: 'lead'
    })
    expect(s.turns).toMatchObject([
      { round: 1, agent: 'claude', role: 'lead', text: '', live: true }
    ])
    s = runReducer(s, { type: 'text', round: 1, agent: 'claude', role: 'lead', chunk: 'Hel' })
    s = runReducer(s, { type: 'text', round: 1, agent: 'claude', role: 'lead', chunk: 'lo' })
    expect(s.turns[0].text).toBe('Hello')
    s = runReducer(s, {
      type: 'turn_end',
      turn: {
        round: 1,
        agent: 'claude',
        role: 'lead',
        text: 'Hello!',
        startedAt: 'a',
        endedAt: 'b'
      }
    })
    expect(s.turns).toEqual([
      {
        round: 1,
        agent: 'claude',
        role: 'lead',
        text: 'Hello!',
        startedAt: 'a',
        endedAt: 'b',
        live: false
      }
    ])
  })
  it('finished sets the record and clears live turns', () => {
    let s = runReducer(emptyRunView, {
      type: 'turn_start',
      round: 1,
      agent: 'claude',
      role: 'lead'
    })
    const rec = sampleRecord()
    s = runReducer(s, { type: 'finished', record: rec })
    expect(s.record).toEqual(rec)
    expect(s.turns.every((t) => !t.live)).toBe(true)
    expect(s.turns).toHaveLength(rec.turns.length)
  })
  it('ignores text for a turn that never started', () => {
    const s = runReducer(emptyRunView, {
      type: 'text',
      round: 2,
      agent: 'codex',
      role: 'reviewer',
      chunk: 'x'
    })
    expect(s).toEqual(emptyRunView)
  })
})
