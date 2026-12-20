import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { augmentPath, findBinary, getToolStatus } from '../../../src/main/tools/detect'
import { DEFAULT_SETTINGS } from '../../../src/shared/types'
import { fakeBinary } from '../../helpers/fakeBinary'

function dirWith(...files: string[]): string {
  const d = mkdtempSync(join(tmpdir(), 'detect-'))
  for (const f of files) {
    writeFileSync(join(d, f), '')
    chmodSync(join(d, f), 0o755)
  }
  return d
}

describe('findBinary', () => {
  it('prefers an existing custom path', async () => {
    const d = dirWith('my-claude')
    expect(await findBinary('claude', join(d, 'my-claude'), { PATH: '' }, 'linux')).toBe(
      join(d, 'my-claude')
    )
  })
  it('ignores a custom path that does not exist', async () => {
    const d = dirWith('claude')
    expect(await findBinary('claude', '/nope/claude', { PATH: d }, 'linux')).toBe(join(d, 'claude'))
  })
  it('searches PATH', async () => {
    const a = dirWith()
    const b = dirWith('codex')
    expect(await findBinary('codex', undefined, { PATH: `${a}:${b}` }, 'linux')).toBe(
      join(b, 'codex')
    )
  })
  it('on windows tries PATHEXT extensions', async () => {
    const d = dirWith('codex.cmd')
    expect(
      await findBinary('codex', undefined, { PATH: d, PATHEXT: '.COM;.EXE;.BAT;.CMD' }, 'win32')
    ).toBe(join(d, 'codex.cmd'))
  })
  it('finds common install folders even when PATH is minimal (apps opened from the Dock)', async () => {
    const home = mkdtempSync(join(tmpdir(), 'home-'))
    mkdirSync(join(home, '.local', 'bin'), { recursive: true })
    writeFileSync(join(home, '.local', 'bin', 'claude'), '')
    chmodSync(join(home, '.local', 'bin', 'claude'), 0o755)
    expect(await findBinary('claude', undefined, { PATH: '/usr/bin', HOME: home }, 'darwin')).toBe(
      join(home, '.local', 'bin', 'claude')
    )
  })
  it('returns undefined when missing', async () => {
    expect(
      await findBinary('codex', undefined, { PATH: dirWith(), HOME: dirWith() }, 'linux')
    ).toBeUndefined()
  })
})

describe('augmentPath', () => {
  it('adds common install folders without duplicating existing entries', () => {
    const p = augmentPath({ PATH: '/usr/bin:/opt/homebrew/bin', HOME: '/Users/a' }, 'darwin')
    const parts = p.split(':')
    expect(parts[0]).toBe('/usr/bin')
    expect(parts).toContain('/Users/a/.local/bin')
    expect(parts.filter((x) => x === '/opt/homebrew/bin')).toHaveLength(1)
  })
})

describe('getToolStatus', () => {
  it('claude: parses loggedIn from auth status JSON', async () => {
    const yes = fakeBinary({ stdout: '{"loggedIn": true, "authMethod": "oauth_token"}\n' })
    expect(
      await getToolStatus('claude', { ...DEFAULT_SETTINGS, claudePath: yes.path })
    ).toMatchObject({ installed: true, signedIn: true, path: yes.path })
    expect(yes.calls()[0].argv).toEqual(['auth', 'status', '--json'])
    const no = fakeBinary({ stdout: '{"loggedIn": false}\n', exitCode: 1 })
    expect(
      await getToolStatus('claude', { ...DEFAULT_SETTINGS, claudePath: no.path })
    ).toMatchObject({ installed: true, signedIn: false })
  })
  it('codex: exit code decides', async () => {
    const yes = fakeBinary({ stdout: 'Logged in using ChatGPT\n' })
    expect(
      await getToolStatus('codex', { ...DEFAULT_SETTINGS, codexPath: yes.path })
    ).toMatchObject({ installed: true, signedIn: true })
    expect(yes.calls()[0].argv).toEqual(['login', 'status'])
    const no = fakeBinary({ stdout: 'Not logged in\n', exitCode: 1 })
    expect(await getToolStatus('codex', { ...DEFAULT_SETTINGS, codexPath: no.path })).toMatchObject(
      { signedIn: false, detail: 'Not logged in' }
    )
  })
  it('not installed', async () => {
    const save = process.env.PATH
    const saveHome = process.env.HOME
    process.env.PATH = dirWith()
    process.env.HOME = dirWith()
    try {
      expect(await getToolStatus('codex', DEFAULT_SETTINGS)).toEqual({
        installed: false,
        signedIn: false
      })
    } finally {
      process.env.PATH = save
      process.env.HOME = saveHome
    }
  })
})
