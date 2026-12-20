import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createHistoryStore } from '../../../src/main/history/store'
import { sampleRecord } from '../../helpers/record'

const dir = (): string => mkdtempSync(join(tmpdir(), 'hist-'))
const ID2 = '9a9a9a9a-2222-4333-8444-555566667777'

describe('history store', () => {
  it('round-trips and lists newest first as summaries', async () => {
    const s = createHistoryStore(join(dir(), 'history'))
    const a = sampleRecord()
    const b = sampleRecord({ id: ID2, createdAt: '2026-12-21T10:00:00.000Z', task: 'second' })
    await s.save(a)
    await s.save(b)
    expect(await s.get(a.id)).toEqual(a)
    expect(await s.list()).toEqual([
      { id: ID2, createdAt: b.createdAt, task: 'second', status: 'done', mode: 'discussion' },
      { id: a.id, createdAt: a.createdAt, task: a.task, status: 'done', mode: 'discussion' }
    ])
  })
  it('overwrites on save and leaves no temp files', async () => {
    const d = dir()
    const s = createHistoryStore(d)
    await s.save(sampleRecord({ status: 'running' }))
    await s.save(sampleRecord({ status: 'done' }))
    expect((await s.get(sampleRecord().id))?.status).toBe('done')
    expect(readdirSync(d)).toEqual([`${sampleRecord().id}.json`])
  })
  it('skips corrupt files in list', async () => {
    const d = dir()
    const s = createHistoryStore(d)
    await s.save(sampleRecord())
    writeFileSync(join(d, `${ID2}.json`), '{not json')
    expect(await s.list()).toHaveLength(1)
    expect(await s.get(ID2)).toBeUndefined()
  })
  it('rejects ids that could escape the folder', async () => {
    const s = createHistoryStore(dir())
    expect(await s.get('../x')).toBeUndefined()
    await expect(s.save(sampleRecord({ id: '../evil' }))).rejects.toThrow()
    await expect(s.remove('../x')).resolves.toBeUndefined()
  })
  it('removes', async () => {
    const s = createHistoryStore(dir())
    await s.save(sampleRecord())
    await s.remove(sampleRecord().id)
    expect(await s.list()).toEqual([])
  })
  it('marks runs left running by a crash as stopped', async () => {
    const s = createHistoryStore(dir())
    await s.save(sampleRecord({ status: 'running', final: undefined }))
    await s.save(sampleRecord({ id: ID2 }))
    expect(await s.recoverInterrupted()).toBe(1)
    const r = await s.get(sampleRecord().id)
    expect(r?.status).toBe('stopped')
    expect(r?.error).toEqual({
      kind: 'stopped',
      message: 'The app closed before this task finished.'
    })
    expect((await s.get(ID2))?.status).toBe('done')
  })
})
