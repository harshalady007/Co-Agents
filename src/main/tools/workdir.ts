import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Mode } from '../../shared/types'

/** Folder mode runs in the user's folder; discussion mode in a fresh empty temp dir, removed afterwards. */
export async function withTurnDir<T>(
  mode: Mode,
  folder: string | undefined,
  fn: (cwd: string) => Promise<T>
): Promise<T> {
  if (mode === 'folder') {
    if (!folder) throw new Error('Folder mode needs a folder')
    return fn(folder)
  }
  const dir = await mkdtemp(join(tmpdir(), 'co-agents-'))
  try {
    return await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
