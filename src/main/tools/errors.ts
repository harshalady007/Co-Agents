import type { ToolError, ToolErrorKind } from '../../shared/types'
import type { RunProcessResult } from './process'

const USAGE =
  /(usage|rate)[ -]?limit|limit (reached|exceeded)|hit your (\w+ ){0,2}limit|limit · resets|too many requests|\b429\b|quota/i
const MODEL =
  /model[^.]{0,40}(is )?not supported|model_not_found|model_not_in_accessible_catalog|issue with the selected model|you may not have access to it/i
const SIGN_IN =
  /not (logged|signed) in|please (run )?\/?login|unauthori[sz]ed|\b401\b|authenticat|invalid api key|token has expired|expired token/i

export function classifyError(text: string): ToolErrorKind {
  if (MODEL.test(text)) return 'model_unavailable'
  if (USAGE.test(text)) return 'usage_limit'
  if (SIGN_IN.test(text)) return 'not_signed_in'
  return 'crashed'
}

/** Turns a finished process plus what the tool reported into a ToolError, or undefined on success. */
export function processFailure(
  proc: RunProcessResult,
  reportedError: string | undefined,
  timeoutMs: number
): ToolError | undefined {
  if (proc.aborted) return { kind: 'stopped', message: 'Stopped' }
  if (proc.timedOut) {
    return {
      kind: 'timeout',
      message: `No answer after ${Math.round(timeoutMs / 60000) || 1} minute(s)`
    }
  }
  if (proc.spawnError) {
    return /ENOENT|not found/i.test(proc.spawnError)
      ? { kind: 'not_installed', message: proc.spawnError }
      : { kind: 'crashed', message: proc.spawnError }
  }
  if (reportedError) return { kind: classifyError(reportedError), message: reportedError }
  if (proc.exitCode !== 0) {
    const message = proc.stderr.trim() || `Exited with code ${proc.exitCode}`
    return { kind: classifyError(message), message }
  }
  return undefined
}
