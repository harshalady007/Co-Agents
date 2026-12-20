import { describe, expect, it } from 'vitest'
import { parseVerdict } from '../../../src/main/orchestrator/verdict'

describe('parseVerdict', () => {
  it('reads a plain verdict line', () => {
    expect(parseVerdict('Looks good.\nVERDICT: APPROVED')).toBe('APPROVED')
  })
  it('accepts bold and lowercase', () => {
    expect(parseVerdict('**Verdict:** approved')).toBe('APPROVED')
    expect(parseVerdict('verdict: changes needed')).toBe('CHANGES NEEDED')
  })
  it('ignores approval in prose', () => {
    expect(parseVerdict('I approved of the intro.\nNothing else.')).toBe('CHANGES NEEDED')
  })
  it('uses the last verdict line', () => {
    expect(parseVerdict('VERDICT: CHANGES NEEDED\n…fixed…\nVERDICT: APPROVED')).toBe('APPROVED')
  })
  it('defaults to changes needed', () => {
    expect(parseVerdict('')).toBe('CHANGES NEEDED')
  })
})
