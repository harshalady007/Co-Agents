import { describe, expect, it } from 'vitest'
import { classifyError } from '../../../src/main/tools/errors'

describe('classifyError', () => {
  it('detects usage limits', () => {
    expect(classifyError('You have hit your usage limit · resets 5pm')).toBe('usage_limit')
    expect(classifyError('429 Too Many Requests')).toBe('usage_limit')
    expect(classifyError("You've hit your usage limit")).toBe('usage_limit')
  })
  it('detects sign-in problems', () => {
    expect(classifyError('Not logged in · Please run /login')).toBe('not_signed_in')
    expect(classifyError('401 Unauthorized')).toBe('not_signed_in')
  })
  it('falls back to crashed', () => {
    expect(classifyError('segfault')).toBe('crashed')
  })
})
