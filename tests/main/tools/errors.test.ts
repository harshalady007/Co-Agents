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
  it('detects the real Claude subscription limit and expiry messages', () => {
    expect(classifyError("You've hit your session limit · resets 3pm")).toBe('usage_limit')
    expect(classifyError("You've hit your limit · resets 5am (Europe/London)")).toBe('usage_limit')
    expect(classifyError("You've hit your monthly spend limit")).toBe('usage_limit')
    expect(classifyError("You've hit your fast limit")).toBe('usage_limit')
    expect(classifyError('OAuth token has expired. Please obtain a new token')).toBe(
      'not_signed_in'
    )
  })
  it('detects models the subscription cannot use', () => {
    expect(
      classifyError(
        "The 'gpt-6.3-astra' model is not supported when using Codex with a ChatGPT account."
      )
    ).toBe('model_unavailable')
    expect(classifyError('model_not_found')).toBe('model_unavailable')
    expect(
      classifyError(
        'There was an issue with the selected model (x). It may not exist or you may not have access to it.'
      )
    ).toBe('model_unavailable')
  })
})
