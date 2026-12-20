import { execFile } from 'node:child_process'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { createTwoFilesPatch } from 'diff'

export interface ChangeTracker {
  /** Unified diff of everything changed in the folder since tracking started. */
  changes(): Promise<string>
}

export const MAX_DIFF_CHARS = 200000
const MAX_FILES = 2000
const MAX_TEXT_BYTES = 1024 * 1024
const SKIP_DIRS = new Set(['node_modules', '.git'])
const NO_CHANGES = '(no files changed)'

type Entry = { kind: 'text'; content: string } | { kind: 'binary'; size: number; mtimeMs: number }
type Snapshot = Map<string, Entry>

function run(cmd: string, args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' }, (err, stdout) =>
      err ? reject(err) : resolve(stdout)
    )
  })
}

async function readEntry(file: string): Promise<Entry | undefined> {
  try {
    const st = await stat(file)
    if (!st.isFile()) return undefined
    if (st.size > MAX_TEXT_BYTES) return { kind: 'binary', size: st.size, mtimeMs: st.mtimeMs }
    const buf = await readFile(file)
    if (buf.subarray(0, 8000).includes(0))
      return { kind: 'binary', size: st.size, mtimeMs: st.mtimeMs }
    return { kind: 'text', content: buf.toString('utf8') }
  } catch {
    return undefined
  }
}

async function listAll(root: string): Promise<string[]> {
  const out: string[] = []
  const walk = async (dir: string): Promise<void> => {
    if (out.length >= MAX_FILES) return
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (out.length >= MAX_FILES) return
      const full = join(dir, e.name)
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) await walk(full)
      } else if (e.isFile()) {
        out.push(relative(root, full).split(sep).join('/'))
      }
    }
  }
  await walk(root)
  return out
}

async function snapshot(root: string, paths: string[]): Promise<Snapshot> {
  const snap: Snapshot = new Map()
  for (const p of paths) {
    const e = await readEntry(join(root, p))
    if (e) snap.set(p, e)
  }
  return snap
}

function sameEntry(a: Entry, b: Entry): boolean {
  if (a.kind === 'text' && b.kind === 'text') return a.content === b.content
  if (a.kind === 'binary' && b.kind === 'binary')
    return a.size === b.size && a.mtimeMs === b.mtimeMs
  return false
}

function diffSnapshots(before: Snapshot, after: Snapshot): string[] {
  const parts: string[] = []
  const paths = [...new Set([...before.keys(), ...after.keys()])].sort()
  for (const p of paths) {
    const a = before.get(p)
    const b = after.get(p)
    if (a && b && sameEntry(a, b)) continue
    if (a?.kind === 'binary' || b?.kind === 'binary') {
      parts.push(`binary/large file changed: ${p}`)
      continue
    }
    const oldText = a?.kind === 'text' ? a.content : ''
    const newText = b?.kind === 'text' ? b.content : ''
    parts.push(
      createTwoFilesPatch(a ? `a/${p}` : '/dev/null', b ? `b/${p}` : '/dev/null', oldText, newText)
    )
  }
  return parts
}

export function capDiff(text: string): string {
  if (text.length <= MAX_DIFF_CHARS) return text
  return `${text.slice(0, MAX_DIFF_CHARS)}\n…(diff truncated)`
}

function finish(parts: string[]): string {
  const text = parts
    .filter((p) => p.trim())
    .join('\n')
    .trim()
  return text ? capDiff(text) : NO_CHANGES
}

async function gitUntracked(folder: string): Promise<string[]> {
  const out = await run('git', ['ls-files', '--others', '--exclude-standard', '-z'], folder)
  return out.split('\0').filter(Boolean).slice(0, MAX_FILES)
}

async function startGitTracking(folder: string): Promise<ChangeTracker | undefined> {
  try {
    const inside = (await run('git', ['rev-parse', '--is-inside-work-tree'], folder)).trim()
    if (inside !== 'true') return undefined
    // `stash create` makes a dangling commit of the current state without touching the stash list.
    const stashed = (await run('git', ['stash', 'create'], folder)).trim()
    const start = stashed || (await run('git', ['rev-parse', 'HEAD'], folder)).trim()
    const untrackedBefore = await snapshot(folder, await gitUntracked(folder))
    return {
      async changes() {
        const tracked = await run('git', ['diff', '--relative', '--no-color', start], folder)
        const untrackedNow = await snapshot(folder, await gitUntracked(folder))
        return finish([tracked, ...diffSnapshots(untrackedBefore, untrackedNow)])
      }
    }
  } catch {
    return undefined // not a repo, no commits yet, or git missing: use snapshots instead
  }
}

export async function startTracking(folder: string): Promise<ChangeTracker> {
  const viaGit = await startGitTracking(folder)
  if (viaGit) return viaGit
  const before = await snapshot(folder, await listAll(folder))
  return {
    async changes() {
      const after = await snapshot(folder, await listAll(folder))
      return finish(diffSnapshots(before, after))
    }
  }
}
