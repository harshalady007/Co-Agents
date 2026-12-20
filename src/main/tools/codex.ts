import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Mode, Role } from '../../shared/types'
import { processFailure } from './errors'
import { runProcess } from './process'
import type { ToolAdapter, TurnRequest, TurnResult } from './types'
import { withTurnDir } from './workdir'

export function codexArgs(
  req: { role: Role; mode: Mode; folder?: string; extraArgs: string[] },
  outFile: string,
  cwd: string
): string[] {
  const sandbox = req.mode === 'folder' && req.role === 'lead' ? 'workspace-write' : 'read-only'
  return [
    'exec',
    '--json',
    '--skip-git-repo-check',
    '--ephemeral',
    '-C',
    cwd,
    '-o',
    outFile,
    '-s',
    sandbox,
    ...req.extraArgs,
    '-'
  ]
}

/** Codex sometimes passes the API's JSON error body through as the message; keep only its text. */
function unwrapApiError(message: string): string {
  if (!message.trimStart().startsWith('{')) return message
  try {
    const body = JSON.parse(message) as { error?: { message?: unknown }; message?: unknown }
    const inner = body.error?.message ?? body.message
    return typeof inner === 'string' && inner ? inner : message
  } catch {
    return message
  }
}

export function parseCodexLine(line: string): {
  message?: string
  error?: string
  completed?: boolean
} {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped JSON from the CLI
  let o: any
  try {
    o = JSON.parse(line)
  } catch {
    return {}
  }
  if (!o || typeof o !== 'object') return {}
  if (
    o.type === 'item.completed' &&
    o.item?.type === 'agent_message' &&
    typeof o.item.text === 'string'
  ) {
    return { message: o.item.text }
  }
  if (o.type === 'turn.completed') return { completed: true }
  if (o.type === 'turn.failed')
    return { error: unwrapApiError(String(o.error?.message ?? 'Turn failed')) }
  if (o.type === 'error') return { error: unwrapApiError(String(o.message ?? 'Error')) }
  return {}
}

export const codexAdapter: ToolAdapter = {
  id: 'codex',
  async runTurn(req: TurnRequest): Promise<TurnResult> {
    const outDir = await mkdtemp(join(tmpdir(), 'co-agents-out-'))
    const outFile = join(outDir, 'last-message.txt')
    try {
      return await withTurnDir(req.mode, req.folder, async (cwd) => {
        let streamed = ''
        let last: string | undefined
        let error: string | undefined
        let completed = false
        const proc = await runProcess({
          binary: req.binary,
          args: codexArgs(req, outFile, cwd),
          cwd,
          stdin: req.prompt,
          timeoutMs: req.timeoutMs,
          signal: req.signal,
          onLine: (line) => {
            const p = parseCodexLine(line)
            if (p.message !== undefined) {
              const chunk = streamed.length > 0 ? `\n\n${p.message}` : p.message
              streamed += chunk
              last = p.message
              req.onText(chunk)
            }
            if (p.error !== undefined) error = p.error
            if (p.completed) completed = true
          }
        })
        // Codex prints passing `error` lines (e.g. reconnecting) during turns that still complete.
        const reported = completed && proc.exitCode === 0 ? undefined : error
        const failure = processFailure(proc, reported, req.timeoutMs)
        if (failure) return { ok: false, error: failure, partialText: streamed }
        const fromFile = await readFile(outFile, 'utf8').catch(() => undefined)
        return { ok: true, text: fromFile?.trim() ? fromFile : (last ?? streamed) }
      })
    } finally {
      await rm(outDir, { recursive: true, force: true })
    }
  }
}
