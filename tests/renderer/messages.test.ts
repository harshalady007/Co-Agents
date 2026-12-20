import { describe, expect, it } from 'vitest'
import { errorText, finalSummary } from '../../src/renderer/src/state/messages'

describe('errorText', () => {
  it('uses plain wording per kind', () => {
    expect(errorText({ kind: 'not_installed', message: 'x', agent: 'claude' }, 10)).toBe(
      "Claude isn't installed. Install it with: npm i -g @anthropic-ai/claude-code"
    )
    expect(errorText({ kind: 'not_installed', message: 'x', agent: 'codex' }, 10)).toBe(
      "ChatGPT isn't installed. Install it with: npm i -g @openai/codex"
    )
    expect(errorText({ kind: 'not_signed_in', message: 'x', agent: 'codex' }, 10)).toBe(
      'Sign in to ChatGPT and try again.'
    )
    expect(errorText({ kind: 'usage_limit', message: 'x', agent: 'claude' }, 10)).toBe(
      'Claude has reached its usage limit. Try again later.'
    )
    expect(errorText({ kind: 'timeout', message: 'x', agent: 'codex' }, 10)).toBe(
      'ChatGPT took longer than 10 minutes.'
    )
    expect(errorText({ kind: 'stopped', message: 'x' }, 10)).toBe('Stopped.')
    expect(errorText({ kind: 'crashed', message: 'boom', agent: 'claude' }, 10)).toBe(
      'Claude stopped unexpectedly: boom'
    )
  })
})

describe('finalSummary', () => {
  it('describes approval', () => {
    expect(finalSummary({ answer: 'a', approved: true, rounds: 2 }, 'codex')).toBe(
      'Approved by ChatGPT in round 2'
    )
    expect(finalSummary({ answer: 'a', approved: false, rounds: 3 }, 'codex')).toBe(
      'Not approved after 3 rounds'
    )
    expect(finalSummary({ answer: 'a', approved: false, rounds: 1 }, 'claude')).toBe(
      'Not approved after 1 round'
    )
  })
})
