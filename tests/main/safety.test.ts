import { describe, expect, it } from 'vitest'
import { isAllowedNavigation, unsafeExtraArgs } from '../../src/main/safety'

describe('unsafeExtraArgs', () => {
  it('allows harmless options', () => {
    expect(unsafeExtraArgs('claude', ['--model', 'opus', '--effort', 'high'])).toEqual([])
    expect(unsafeExtraArgs('codex', ['-m', 'gpt-5', '--model', 'x'])).toEqual([])
  })
  it('refuses options that widen Claude tools or permissions', () => {
    expect(unsafeExtraArgs('claude', ['--tools', 'default'])).toEqual(['--tools'])
    expect(unsafeExtraArgs('claude', ['--permission-mode', 'bypassPermissions'])).toEqual([
      '--permission-mode'
    ])
    expect(unsafeExtraArgs('claude', ['--permission-mode=bypassPermissions'])).toEqual([
      '--permission-mode=bypassPermissions'
    ])
    expect(unsafeExtraArgs('claude', ['--dangerously-skip-permissions'])).toEqual([
      '--dangerously-skip-permissions'
    ])
    expect(unsafeExtraArgs('claude', ['--allowedTools', 'Bash'])).toEqual(['--allowedTools'])
    expect(unsafeExtraArgs('claude', ['--allowed-tools', 'Bash', '--add-dir', '/'])).toEqual([
      '--allowed-tools',
      '--add-dir'
    ])
    expect(unsafeExtraArgs('claude', ['--mcp-config', 'x.json', '--settings', 's.json'])).toEqual([
      '--mcp-config',
      '--settings'
    ])
  })
  it('refuses options that loosen the Codex sandbox', () => {
    expect(unsafeExtraArgs('codex', ['-s', 'danger-full-access'])).toEqual(['-s'])
    expect(unsafeExtraArgs('codex', ['--sandbox', 'workspace-write'])).toEqual(['--sandbox'])
    expect(unsafeExtraArgs('codex', ['--dangerously-bypass-approvals-and-sandbox'])).toEqual([
      '--dangerously-bypass-approvals-and-sandbox'
    ])
    expect(unsafeExtraArgs('codex', ['--full-auto', '--approve-for-me'])).toEqual([
      '--full-auto',
      '--approve-for-me'
    ])
    expect(unsafeExtraArgs('codex', ['-c', 'sandbox_mode="danger-full-access"'])).toEqual(['-c'])
    expect(unsafeExtraArgs('codex', ['--config', 'approval_policy=never'])).toEqual(['--config'])
    expect(unsafeExtraArgs('codex', ['-c', 'model="o3"'])).toEqual([])
    expect(unsafeExtraArgs('codex', ['--add-dir', '/', '-C', '/'])).toEqual(['--add-dir', '-C'])
  })
})

describe('isAllowedNavigation', () => {
  it('allows only the dev server in development', () => {
    expect(isAllowedNavigation('http://localhost:5173/', 'http://localhost:5173')).toBe(true)
    expect(isAllowedNavigation('http://localhost:5173/x', 'http://localhost:5173')).toBe(true)
    expect(isAllowedNavigation('http://localhost:5174/', 'http://localhost:5173')).toBe(false)
  })
  it('blocks everything else', () => {
    expect(isAllowedNavigation('https://evil.example/', undefined)).toBe(false)
    expect(isAllowedNavigation('file:///Users/a/Downloads/page.html', undefined)).toBe(false)
  })
})
