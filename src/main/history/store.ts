import { readdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { RunRecord, RunSummary } from '../../shared/types'
import { writeFileAtomic } from '../fsutil'

const ID = /^[a-zA-Z0-9-]{8,64}$/

export interface HistoryStore {
  save(r: RunRecord): Promise<void>
  list(): Promise<RunSummary[]>
  get(id: string): Promise<RunRecord | undefined>
  remove(id: string): Promise<void>
  /** Marks runs left `running` by a crash or forced quit as stopped; returns how many. */
  recoverInterrupted(): Promise<number>
}

export function createHistoryStore(dir: string): HistoryStore {
  const fileFor = (id: string): string | undefined =>
    ID.test(id) ? join(dir, `${id}.json`) : undefined

  const read = async (file: string): Promise<RunRecord | undefined> => {
    try {
      const r = JSON.parse(await readFile(file, 'utf8')) as RunRecord
      return r && typeof r.id === 'string' && Array.isArray(r.turns) ? r : undefined
    } catch {
      return undefined
    }
  }

  return {
    async save(r) {
      const file = fileFor(r.id)
      if (!file) throw new Error(`Invalid run id: ${r.id}`)
      await writeFileAtomic(file, JSON.stringify(r, null, 2))
    },
    async list() {
      let names: string[]
      try {
        names = await readdir(dir)
      } catch {
        return []
      }
      const records = await Promise.all(
        names.filter((n) => n.endsWith('.json')).map((n) => read(join(dir, n)))
      )
      return records
        .filter((r): r is RunRecord => r !== undefined)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(({ id, createdAt, task, status, mode }) => ({ id, createdAt, task, status, mode }))
    },
    async get(id) {
      const file = fileFor(id)
      return file ? read(file) : undefined
    },
    async recoverInterrupted() {
      let count = 0
      for (const summary of await this.list()) {
        if (summary.status !== 'running') continue
        const r = await this.get(summary.id)
        if (!r) continue
        r.status = 'stopped'
        r.error = { kind: 'stopped', message: 'The app closed before this task finished.' }
        await this.save(r)
        count++
      }
      return count
    },
    async remove(id) {
      const file = fileFor(id)
      if (file) await rm(file, { force: true })
    }
  }
}
