import { readFile } from 'node:fs/promises'
import { clampRounds, DEFAULT_SETTINGS, type Settings } from '../shared/types'
import { writeFileAtomic } from './fsutil'

function sanitize(raw: unknown): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS }
  if (!raw || typeof raw !== 'object') return s
  const r = raw as Record<string, unknown>
  if (typeof r.claudePath === 'string' && r.claudePath) s.claudePath = r.claudePath
  if (typeof r.codexPath === 'string' && r.codexPath) s.codexPath = r.codexPath
  if (r.lead === 'claude' || r.lead === 'codex') s.lead = r.lead
  if (typeof r.maxRounds === 'number') s.maxRounds = clampRounds(r.maxRounds)
  if (typeof r.turnTimeoutMin === 'number' && r.turnTimeoutMin > 0)
    s.turnTimeoutMin = Math.min(120, r.turnTimeoutMin)
  if (typeof r.claudeExtraArgs === 'string') s.claudeExtraArgs = r.claudeExtraArgs
  if (typeof r.codexExtraArgs === 'string') s.codexExtraArgs = r.codexExtraArgs
  if (typeof r.folderWarningAcknowledged === 'boolean')
    s.folderWarningAcknowledged = r.folderWarningAcknowledged
  return s
}

export async function loadSettings(file: string): Promise<Settings> {
  try {
    return sanitize(JSON.parse(await readFile(file, 'utf8')))
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export async function saveSettings(file: string, s: Settings): Promise<void> {
  await writeFileAtomic(file, JSON.stringify(sanitize(s), null, 2))
}
