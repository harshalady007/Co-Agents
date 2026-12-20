import type { Mode, Role } from '../../shared/types'
import { processFailure } from './errors'
import { runProcess } from './process'
import type { ToolAdapter, TurnRequest, TurnResult } from './types'
import { withTurnDir } from './workdir'

const BASE_ARGS = [
  '-p',
  '--output-format',
  'stream-json',
  '--verbose',
  '--include-partial-messages',
  '--no-session-persistence',
  // Ignore the user's own MCP servers, whose tools could write even in read-only turns.
  '--strict-mcp-config'
]

export function claudeArgs(req: { role: Role; mode: Mode; extraArgs: string[] }): string[] {
  let tools: string[]
  if (req.mode === 'discussion') tools = ['--tools', '', '--permission-mode', 'dontAsk']
  else if (req.role === 'lead')
    tools = ['--tools', 'Read,Edit,Write,Glob,Grep', '--permission-mode', 'acceptEdits']
  else tools = ['--tools', 'Read,Glob,Grep', '--permission-mode', 'dontAsk']
  return [...BASE_ARGS, ...tools, ...req.extraArgs]
}

export interface ClaudeLine {
  delta?: string
  final?: string
  error?: string
  messageStart?: boolean
}

export function parseClaudeLine(line: string): ClaudeLine {
  let obj: unknown
  try {
    obj = JSON.parse(line)
  } catch {
    return {}
  }
  if (!obj || typeof obj !== 'object') return {}
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped JSON from the CLI
  const o = obj as Record<string, any>
  if (o.type === 'stream_event' && o.event) {
    if (o.event.type === 'message_start') return { messageStart: true }
    const d = o.event.delta
    if (
      o.event.type === 'content_block_delta' &&
      d?.type === 'text_delta' &&
      typeof d.text === 'string'
    ) {
      return { delta: d.text }
    }
    return {}
  }
  if (o.type === 'result') {
    const failed =
      o.is_error === true || (typeof o.subtype === 'string' && o.subtype.startsWith('error'))
    if (failed) {
      const msg =
        typeof o.result === 'string' && o.result
          ? o.result
          : Array.isArray(o.errors) && o.errors.length
            ? o.errors.join('; ')
            : String(o.subtype ?? 'error')
      return { error: msg }
    }
    return { final: typeof o.result === 'string' ? o.result : '' }
  }
  return {}
}

export const claudeAdapter: ToolAdapter = {
  id: 'claude',
  async runTurn(req: TurnRequest): Promise<TurnResult> {
    return withTurnDir(req.mode, req.folder, async (cwd) => {
      let streamed = ''
      let final: string | undefined
      let error: string | undefined
      const proc = await runProcess({
        binary: req.binary,
        args: claudeArgs(req),
        cwd,
        stdin: req.prompt,
        timeoutMs: req.timeoutMs,
        signal: req.signal,
        onLine: (line) => {
          const p = parseClaudeLine(line)
          let chunk = p.delta
          if (p.messageStart && streamed.length > 0) chunk = '\n\n'
          if (chunk) {
            streamed += chunk
            req.onText(chunk)
          }
          if (p.final !== undefined) final = p.final
          if (p.error !== undefined) error = p.error
        }
      })
      const failure = processFailure(proc, error, req.timeoutMs)
      if (failure) return { ok: false, error: failure, partialText: streamed }
      return { ok: true, text: final || streamed }
    })
  }
}
