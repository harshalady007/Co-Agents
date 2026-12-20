import { describe, expect, it } from 'vitest'
import { toMarkdown } from '../../../src/main/history/markdown'
import { sampleRecord } from '../../helpers/record'

describe('toMarkdown', () => {
  it('has title, final answer and labelled rounds', () => {
    const md = toMarkdown(sampleRecord())
    expect(md.split('\n')[0]).toBe('# Write a haiku about autumn')
    expect(md).toContain('## Final answer')
    expect(md).toContain('Approved by ChatGPT in round 1')
    expect(md).toContain('### Round 1 · Claude (lead)')
    expect(md).toContain('### Round 1 · ChatGPT (reviewer)')
    expect(md).not.toContain('## Open objections')
  })
  it('limits the title to 80 characters', () => {
    expect(
      toMarkdown(sampleRecord({ task: 'x'.repeat(200) })).split('\n')[0].length
    ).toBeLessThanOrEqual(82)
  })
  it('shows open objections when not approved', () => {
    const md = toMarkdown(
      sampleRecord({
        final: { answer: 'A', approved: false, rounds: 3, openObjections: 'still wrong' }
      })
    )
    expect(md).toContain('Not approved after 3 rounds')
    expect(md).toContain('## Open objections')
    expect(md).toContain('still wrong')
  })
  it('shows the error for failed runs', () => {
    const md = toMarkdown(
      sampleRecord({
        status: 'failed',
        final: undefined,
        error: { kind: 'usage_limit', message: 'limit hit', agent: 'codex' }
      })
    )
    expect(md).toContain('limit hit')
  })
})
