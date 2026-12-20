import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { startTracking } from '../../../src/main/workspace/changes'

function folder(files: Record<string, string | Buffer>): string {
  const d = mkdtempSync(join(tmpdir(), 'ws-'))
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(join(d, p, '..'), { recursive: true })
    writeFileSync(join(d, p), c)
  }
  return d
}

function git(dir: string, ...args: string[]): string {
  return execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], {
    cwd: dir,
    encoding: 'utf8'
  })
}

describe('startTracking (plain folder)', () => {
  it('reports modified, added and deleted text files', async () => {
    const d = folder({ 'a.txt': 'one\n', 'sub/b.txt': 'bee\n', 'gone.txt': 'bye\n' })
    const t = await startTracking(d)
    writeFileSync(join(d, 'a.txt'), 'two\n')
    writeFileSync(join(d, 'new.txt'), 'fresh\n')
    rmSync(join(d, 'gone.txt'))
    const diff = await t.changes()
    expect(diff).toContain('a.txt')
    expect(diff).toContain('-one')
    expect(diff).toContain('+two')
    expect(diff).toContain('new.txt')
    expect(diff).toContain('+fresh')
    expect(diff).toContain('gone.txt')
    expect(diff).toContain('-bye')
    expect(diff).not.toContain('sub/b.txt')
  })
  it('skips node_modules and lists binary or large files by path only', async () => {
    const d = folder({
      'node_modules/x.js': 'x',
      'img.bin': Buffer.from([0, 1, 2]),
      'big.txt': 'a'
    })
    const t = await startTracking(d)
    writeFileSync(join(d, 'node_modules/x.js'), 'changed')
    writeFileSync(join(d, 'img.bin'), Buffer.from([0, 9, 9]))
    writeFileSync(join(d, 'big.txt'), 'b'.repeat(1024 * 1024 + 10))
    const diff = await t.changes()
    expect(diff).not.toContain('node_modules')
    expect(diff).toContain('binary/large file changed: img.bin')
    expect(diff).toContain('binary/large file changed: big.txt')
  })
  it('no changes', async () => {
    const d = folder({ 'a.txt': 'one\n' })
    const t = await startTracking(d)
    expect(await t.changes()).toBe('(no files changed)')
  })
  it('cuts very long diffs', async () => {
    const d = folder({ 'a.txt': '' })
    const t = await startTracking(d)
    writeFileSync(join(d, 'a.txt'), 'line of text\n'.repeat(30000))
    const diff = await t.changes()
    expect(diff.length).toBeLessThanOrEqual(200000 + 40)
    expect(diff.endsWith('…(diff truncated)')).toBe(true)
  })
})

describe('startTracking (git folder)', () => {
  function repo(): string {
    const d = folder({ 'tracked.txt': 'v1\n', 'dirty.txt': 'clean\n' })
    git(d, 'init', '-q')
    git(d, 'add', '.')
    git(d, 'commit', '-q', '-m', 'init')
    writeFileSync(join(d, 'dirty.txt'), 'dirty before run\n')
    writeFileSync(join(d, 'old-untracked.txt'), 'was here\n')
    return d
  }
  it('reports only changes made since tracking started', async () => {
    const d = repo()
    const t = await startTracking(d)
    writeFileSync(join(d, 'tracked.txt'), 'v2\n')
    writeFileSync(join(d, 'brand-new.txt'), 'hello\n')
    const diff = await t.changes()
    expect(diff).toContain('+v2')
    expect(diff).toContain('brand-new.txt')
    expect(diff).toContain('+hello')
    expect(diff).not.toContain('dirty before run')
  })
  it('untracked file that existed before and was not touched is not reported', async () => {
    const d = repo()
    const t = await startTracking(d)
    writeFileSync(join(d, 'tracked.txt'), 'v2\n')
    expect(await t.changes()).not.toContain('old-untracked.txt')
  })
  it('does not change the git index or stash list', async () => {
    const d = repo()
    const before = git(d, 'status', '--porcelain')
    const t = await startTracking(d)
    await t.changes()
    expect(git(d, 'status', '--porcelain')).toBe(before)
    expect(git(d, 'stash', 'list')).toBe('')
  })
})
