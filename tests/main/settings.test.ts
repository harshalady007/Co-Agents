import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadSettings, saveSettings } from '../../src/main/settings'
import { DEFAULT_SETTINGS } from '../../src/shared/types'

const file = (): string => join(mkdtempSync(join(tmpdir(), 'set-')), 'settings.json')

describe('settings', () => {
  it('missing or corrupt -> defaults', async () => {
    expect(await loadSettings(file())).toEqual(DEFAULT_SETTINGS)
    const f = file()
    writeFileSync(f, 'nope')
    expect(await loadSettings(f)).toEqual(DEFAULT_SETTINGS)
  })
  it('partial file merged over defaults; rounds clamped; bad lead ignored', async () => {
    const f = file()
    writeFileSync(f, JSON.stringify({ maxRounds: 9, codexPath: '/c', lead: 'gpt' }))
    expect(await loadSettings(f)).toEqual({ ...DEFAULT_SETTINGS, maxRounds: 5, codexPath: '/c' })
  })
  it('round-trips', async () => {
    const f = file()
    const s = { ...DEFAULT_SETTINGS, lead: 'codex' as const, turnTimeoutMin: 20 }
    await saveSettings(f, s)
    expect(await loadSettings(f)).toEqual(s)
  })
})
