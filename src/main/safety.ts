import type { AgentId } from '../shared/types'

/**
 * Options that would loosen what the app allows each tool (tools, permissions, sandbox, extra
 * folders, other config). Extra options are for things like the model, not for these.
 */
const UNSAFE: Record<AgentId, RegExp[]> = {
  claude: [
    /^--tools\b/,
    /^--(allowed|disallowed)-?tools\b/i,
    /^--permission-mode\b/,
    /^--dangerously/,
    /^--allow-dangerously/,
    /^--add-dir\b/,
    /^--mcp-config\b/,
    /^--settings\b/,
    /^--bare\b/,
    /^--agents?\b/,
    /^--plugin-dir\b/
  ],
  codex: [
    /^-s$/,
    /^--sandbox\b/,
    /^--dangerously/,
    /^--full-auto\b/,
    /^--approve-for-me\b/,
    /^--add-dir\b/,
    /^-C$/,
    /^--cd\b/,
    /^-a$/,
    /^--ask-for-approval\b/,
    /^-p$/,
    /^--profile\b/
  ]
}
const CODEX_CONFIG_FLAG = /^(-c|--config)$/
const RISKY_CONFIG = /^(sandbox|approval|shell|mcp|profile|features)/i

/** The extra options that are not allowed, in the order given. */
export function unsafeExtraArgs(agent: AgentId, args: string[]): string[] {
  const bad: string[] = []
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (agent === 'codex' && CODEX_CONFIG_FLAG.test(a)) {
      if (RISKY_CONFIG.test(args[i + 1] ?? '')) bad.push(a)
      i++
      continue
    }
    if (UNSAFE[agent].some((re) => re.test(a))) bad.push(a)
  }
  return bad
}

/** The window may only show the app itself; dropped files or links must not replace it. */
export function isAllowedNavigation(url: string, devServerUrl: string | undefined): boolean {
  if (!devServerUrl) return false
  try {
    return new URL(url).origin === new URL(devServerUrl).origin
  } catch {
    return false
  }
}
