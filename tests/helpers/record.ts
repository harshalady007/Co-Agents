import type { RunRecord } from '../../src/shared/types'

export function sampleRecord(over: Partial<RunRecord> = {}): RunRecord {
  return {
    id: '3f2b9c1e-1111-4222-8333-444455556666',
    createdAt: '2026-12-20T10:00:00.000Z',
    task: 'Write a haiku about autumn\nwith a second line of detail',
    mode: 'discussion',
    lead: 'claude',
    reviewer: 'codex',
    maxRounds: 3,
    status: 'done',
    turns: [
      { round: 1, agent: 'claude', role: 'lead', text: 'Leaves fall', startedAt: 'x' },
      {
        round: 1,
        agent: 'codex',
        role: 'reviewer',
        text: 'Nice\nVERDICT: APPROVED',
        verdict: 'APPROVED',
        startedAt: 'x'
      }
    ],
    final: { answer: 'Leaves fall', approved: true, rounds: 1 },
    ...over
  }
}
