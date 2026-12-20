import { spawn, spawnSync } from 'node:child_process'
import type { AgentId, Settings } from '../../shared/types'
import { findBinary } from './detect'

export function loginCommand(agent: AgentId): string[] {
  return agent === 'claude' ? ['claude', 'auth', 'login'] : ['codex', 'login']
}

function shQuote(s: string): string {
  return /^[\w./=:-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`
}

const LINUX_TERMINALS: { command: string; prefix: string[] }[] = [
  { command: 'x-terminal-emulator', prefix: ['-e'] },
  { command: 'gnome-terminal', prefix: ['--'] },
  { command: 'konsole', prefix: ['-e'] },
  { command: 'xterm', prefix: ['-e'] }
]

function onPath(cmd: string): boolean {
  return spawnSync('which', [cmd], { stdio: 'ignore' }).status === 0
}

export function terminalLaunch(
  binary: string,
  args: string[],
  platform: NodeJS.Platform,
  available: (cmd: string) => boolean = () => true
): { command: string; args: string[]; windowsVerbatimArguments?: boolean } | null {
  if (platform === 'darwin') {
    const line = [binary, ...args].map(shQuote).join(' ')
    const escaped = line.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    return {
      command: 'osascript',
      args: [
        '-e',
        `tell application "Terminal" to do script "${escaped}"`,
        '-e',
        'tell application "Terminal" to activate'
      ]
    }
  }
  if (platform === 'win32') {
    // Quoted by hand: Node's own quoting would mangle start's empty title argument.
    const line = [binary, ...args].map((a) => `"${a.replace(/"/g, '""')}"`).join(' ')
    return {
      command: 'cmd.exe',
      args: ['/d', '/c', `start "Co-Agents sign-in" cmd.exe /k "${line}"`],
      windowsVerbatimArguments: true
    }
  }
  for (const t of LINUX_TERMINALS) {
    if (available(t.command)) return { command: t.command, args: [...t.prefix, binary, ...args] }
  }
  return null
}

export async function openLogin(
  agent: AgentId,
  settings: Settings
): Promise<{ opened: boolean; manualCommand: string }> {
  const [, ...args] = loginCommand(agent)
  const manualCommand = loginCommand(agent).join(' ')
  const binary = await findBinary(
    agent,
    agent === 'claude' ? settings.claudePath : settings.codexPath,
    process.env,
    process.platform
  )
  if (!binary) return { opened: false, manualCommand }
  const launch = terminalLaunch(binary, args, process.platform, onPath)
  if (!launch) return { opened: false, manualCommand }
  return new Promise((resolve) => {
    const child = spawn(launch.command, launch.args, {
      detached: true,
      stdio: 'ignore',
      shell: false,
      windowsVerbatimArguments: launch.windowsVerbatimArguments
    })
    child.once('error', () => resolve({ opened: false, manualCommand }))
    child.once('spawn', () => {
      child.unref()
      resolve({ opened: true, manualCommand })
    })
  })
}
