import { describe, expect, it } from 'vitest'
import {
  leadDraftPrompt,
  leadRevisePrompt,
  reviewPrompt
} from '../../../src/main/orchestrator/prompts'

describe('prompts', () => {
  it('review prompt demands both verdict forms', () => {
    const p = reviewPrompt('t', 'discussion', 'A')
    expect(p).toContain('VERDICT: APPROVED')
    expect(p).toContain('VERDICT: CHANGES NEEDED')
    expect(p).toContain('A')
  })
  it('folder review prompt includes the changes', () => {
    expect(reviewPrompt('t', 'folder', 'A', 'DIFF')).toContain('DIFF')
  })
  it('revise prompt includes previous answer then critique', () => {
    expect(leadRevisePrompt('t', 'discussion', 'OLD', 'CRIT')).toMatch(/OLD[\s\S]*CRIT/)
  })
  it('folder draft prompt tells the lead to edit files', () => {
    expect(leadDraftPrompt('t', 'folder')).toMatch(/edit files/i)
    expect(leadDraftPrompt('my task', 'discussion')).toContain('my task')
  })
})
