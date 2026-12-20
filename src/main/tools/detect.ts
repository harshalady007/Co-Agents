import { accessSync, constants, statSync } from 'node:fs'
import path from 'node:path'
import type { AgentId, Settings, ToolStatus } from '../../shared/types'
import { runProcess } from './process'

function pathMod(platform: NodeJS.Platform): typeof path.posix {
  return platform === 'win32' ? path.win32 : path.posix
}

function delimiter(platform: NodeJS.Platform): string {
  return platform === 'win32' ? ';' : ':'
}

/** Folders the CLIs' installers commonly use, which apps started from a Dock or menu may not have on PATH. */
export function commonDirs(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string[] {
  const p = pathMod(platform)
  if (platform === 'win32') {
    const dirs: string[] = []
    if (env.APPDATA) dirs.push(p.join(env.APPDATA, 'npm'))
    if (env.USERPROFILE) dirs.push(p.join(env.USERPROFILE, '.local', 'bin'))
    if (env.LOCALAPPDATA) dirs.push(p.join(env.LOCALAPPDATA, 'Programs', 'nodejs'))
    if (env.ProgramFiles) dirs.push(p.join(env.ProgramFiles, 'nodejs'))
    return dirs
  }
  const home = env.HOME
  const dirs = home
    ? [
        p.join(home, '.local', 'bin'),
        p.join(home, '.claude', 'local'),
        p.join(home, '.npm-global', 'bin'),
        p.join(home, '.volta', 'bin'),
        p.join(home, 'bin')
      ]
    : []
  dirs.push('/opt/homebrew/bin', '/usr/local/bin', '/usr/bin')
  return dirs
}

/** PATH with the common install folders appended (existing order kept, no duplicates). */
export function augmentPath(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string {
  const sep = delimiter(platform)
  const current = (env.PATH ?? env.Path ?? '').split(sep).filter(Boolean)
  const out = [...current]
  for (const d of commonDirs(env, platform)) if (!out.includes(d)) out.push(d)
  return out.join(sep)
}

function isFile(file: string, platform: NodeJS.Platform): boolean {
  try {
    if (!statSync(file).isFile()) return false
    if (platform !== 'win32') accessSync(file, constants.X_OK)
    return true
  } catch {
    return false
  }
}

export async function findBinary(
  name: 'claude' | 'codex',
  customPath: string | undefined,
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform
): Promise<string | undefined> {
  if (customPath && isFile(customPath, platform)) return customPath
  const dirs = augmentPath(env, platform).split(delimiter(platform))
  const exts =
    platform === 'win32'
      ? (env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD')
          .split(';')
          .filter(Boolean)
          .map((e) => e.toLowerCase())
      : ['']
  for (const dir of dirs) {
    for (const ext of exts) {
      // Host path rules: on a real Windows machine this is path.win32.
      const candidate = path.join(dir, name + ext)
      if (isFile(candidate, platform)) return candidate
    }
  }
  return undefined
}

const STATUS_TIMEOUT_MS = 15000

export async function getToolStatus(agent: AgentId, settings: Settings): Promise<ToolStatus> {
  const custom = agent === 'claude' ? settings.claudePath : settings.codexPath
  const binary = await findBinary(agent, custom, process.env, process.platform)
  if (!binary) return { installed: false, signedIn: false }
  const lines: string[] = []
  const proc = await runProcess({
    binary,
    args: agent === 'claude' ? ['auth', 'status', '--json'] : ['login', 'status'],
    cwd: process.cwd(),
    stdin: '',
    timeoutMs: STATUS_TIMEOUT_MS,
    signal: new AbortController().signal,
    onLine: (l) => lines.push(l)
  })
  if (proc.timedOut)
    return { installed: true, path: binary, signedIn: false, detail: 'status check timed out' }
  if (proc.spawnError)
    return { installed: true, path: binary, signedIn: false, detail: proc.spawnError }
  const output = lines.join('\n').trim()
  if (agent === 'claude') {
    try {
      const parsed = JSON.parse(output) as { loggedIn?: boolean }
      return { installed: true, path: binary, signedIn: parsed.loggedIn === true }
    } catch {
      return {
        installed: true,
        path: binary,
        signedIn: false,
        detail: output || proc.stderr.trim()
      }
    }
  }
  const signedIn = proc.exitCode === 0
  return {
    installed: true,
    path: binary,
    signedIn,
    ...(signedIn ? {} : { detail: output || proc.stderr.trim() })
  }
}
