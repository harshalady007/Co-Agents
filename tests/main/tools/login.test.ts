import { describe, expect, it } from 'vitest'
import { loginCommand, terminalLaunch } from '../../../src/main/tools/login'

describe('login', () => {
  it('login commands', () => {
    expect(loginCommand('claude')).toEqual(['claude', 'auth', 'login'])
    expect(loginCommand('codex')).toEqual(['codex', 'login'])
  })
  it('macOS uses Terminal via osascript with the full path quoted', () => {
    const t = terminalLaunch('/Users/a b/bin/claude', ['auth', 'login'], 'darwin')
    expect(t?.command).toBe('osascript')
    expect(t?.args.join(' ')).toContain("'/Users/a b/bin/claude' auth login")
  })
  it('windows opens a new cmd window', () => {
    const t = terminalLaunch('C:\\Program Files\\b\\codex.cmd', ['login'], 'win32')
    expect(t?.command.toLowerCase()).toMatch(/cmd(\.exe)?$/)
    expect(t?.windowsVerbatimArguments).toBe(true)
    expect(t?.args.join(' ')).toContain('/k ""C:\\Program Files\\b\\codex.cmd" "login""')
  })
  it('linux uses the first available terminal', () => {
    expect(terminalLaunch('/b/codex', ['login'], 'linux')?.command).toBe('x-terminal-emulator')
    const t = terminalLaunch('/b/codex', ['login'], 'linux', (c) => c === 'gnome-terminal')
    expect(t).toEqual({ command: 'gnome-terminal', args: ['--', '/b/codex', 'login'] })
    expect(terminalLaunch('/b/codex', ['login'], 'linux', () => false)).toBeNull()
  })
})
