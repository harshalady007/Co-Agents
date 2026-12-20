import { spawn } from 'node:child_process'
import treeKill from 'tree-kill'

export interface SpawnSpec {
  command: string
  args: string[]
  shell: false
  windowsVerbatimArguments?: boolean
}

function winQuote(s: string): string {
  return `"${s.replace(/"/g, '""')}"`
}

/**
 * On Windows, npm installs CLIs as `.cmd` shims, which Node can only start through cmd.exe.
 * Everything is quoted so paths with spaces or accents survive; the prompt never goes here.
 */
export function resolveSpawn(binary: string, args: string[], platform: NodeJS.Platform): SpawnSpec {
  if (platform === 'win32' && /\.(cmd|bat)$/i.test(binary)) {
    const line = [binary, ...args].map(winQuote).join(' ')
    const comspec = process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe'
    return {
      command: comspec.toLowerCase().endsWith('cmd.exe') ? comspec : 'cmd.exe',
      args: ['/d', '/s', '/c', `"${line}"`],
      shell: false,
      windowsVerbatimArguments: true
    }
  }
  return { command: binary, args, shell: false }
}

export interface RunProcessOptions {
  binary: string
  args: string[]
  cwd: string
  stdin: string
  timeoutMs: number
  signal: AbortSignal
  onLine(line: string): void
  platform?: NodeJS.Platform
}

export interface RunProcessResult {
  exitCode: number | null
  stderr: string
  timedOut: boolean
  aborted: boolean
  spawnError?: string
}

const STDERR_LIMIT = 64 * 1024

export function runProcess(opts: RunProcessOptions): Promise<RunProcessResult> {
  return new Promise((resolve) => {
    if (opts.signal.aborted) {
      resolve({ exitCode: null, stderr: '', timedOut: false, aborted: true })
      return
    }
    const spec = resolveSpawn(opts.binary, opts.args, opts.platform ?? process.platform)
    const child = spawn(spec.command, spec.args, {
      cwd: opts.cwd,
      shell: false,
      windowsVerbatimArguments: spec.windowsVerbatimArguments,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    })

    let stderr = ''
    let buffer = ''
    let timedOut = false
    let aborted = false
    let spawnError: string | undefined
    let done = false

    const kill = (): void => {
      if (child.pid !== undefined) treeKill(child.pid, 'SIGKILL', () => {})
    }
    const timer = setTimeout(() => {
      timedOut = true
      kill()
    }, opts.timeoutMs)
    const onAbort = (): void => {
      aborted = true
      kill()
    }
    opts.signal.addEventListener('abort', onAbort, { once: true })

    const finish = (exitCode: number | null): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      opts.signal.removeEventListener('abort', onAbort)
      if (buffer.length > 0) opts.onLine(buffer.replace(/\r$/, ''))
      buffer = ''
      resolve({ exitCode, stderr, timedOut, aborted, spawnError })
    }

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      buffer += chunk
      let idx: number
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).replace(/\r$/, '')
        buffer = buffer.slice(idx + 1)
        opts.onLine(line)
      }
    })
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => {
      if (stderr.length < STDERR_LIMIT) stderr += chunk
    })
    child.on('error', (err) => {
      spawnError = err.message
      finish(null)
    })
    child.on('close', (code) => finish(code))

    child.stdin.on('error', () => {})
    child.stdin.end(opts.stdin)
  })
}
