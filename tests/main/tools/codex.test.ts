import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { codexAdapter, codexArgs, parseCodexLine } from '../../../src/main/tools/codex'
import type { TurnRequest } from '../../../src/main/tools/types'
import { fakeBinary } from '../../helpers/fakeBinary'

const fx = (n: string): string => join(__dirname, '../../fixtures', n)
const common = (cwd: string): string[] => [
  'exec',
  '--json',
  '--skip-git-repo-check',
  '--ephemeral',
  '-C',
  cwd,
  '-o',
  '/t/out.txt'
]
const WRITE_OUT = "fs.writeFileSync(argv[argv.indexOf('-o') + 1], 'FROM FILE')"

function req(binary: string, over: Partial<TurnRequest> = {}): TurnRequest & { chunks: string[] } {
  const chunks: string[] = []
  return {
    prompt: 'PROMPT-TEXT',
    role: 'lead',
    mode: 'discussion',
    binary,
    extraArgs: [],
    timeoutMs: 5000,
    signal: new AbortController().signal,
    onText: (c) => chunks.push(c),
    chunks,
    ...over
  }
}

describe('codexArgs', () => {
  it('discussion is read-only and reads prompt from stdin', () => {
    expect(
      codexArgs({ role: 'lead', mode: 'discussion', extraArgs: [] }, '/t/out.txt', '/tmp/x')
    ).toEqual([...common('/tmp/x'), '-s', 'read-only', '-'])
  })
  it('folder lead may write the workspace', () => {
    expect(
      codexArgs({ role: 'lead', mode: 'folder', folder: '/w', extraArgs: [] }, '/t/out.txt', '/w')
    ).toEqual([...common('/w'), '-s', 'workspace-write', '-'])
  })
  it('folder reviewer is read-only; extra args before the dash', () => {
    expect(
      codexArgs(
        { role: 'reviewer', mode: 'folder', folder: '/w', extraArgs: ['-m', 'x'] },
        '/t/out.txt',
        '/w'
      )
    ).toEqual([...common('/w'), '-s', 'read-only', '-m', 'x', '-'])
  })
  it('never uses dangerous modes', () => {
    expect(
      codexArgs({ role: 'lead', mode: 'folder', folder: '/w', extraArgs: [] }, 'o', '/w').join(' ')
    ).not.toMatch(/danger/)
  })
})

describe('parseCodexLine', () => {
  it('reads agent messages only', () => {
    expect(
      parseCodexLine('{"type":"item.completed","item":{"type":"agent_message","text":"Hello"}}')
    ).toEqual({ message: 'Hello' })
    expect(
      parseCodexLine('{"type":"item.completed","item":{"type":"command_execution","command":"ls"}}')
    ).toEqual({})
    expect(parseCodexLine('garbage')).toEqual({})
  })
  it('reads failures', () => {
    expect(
      parseCodexLine('{"type":"turn.failed","error":{"message":"You\'ve hit your usage limit"}}')
    ).toEqual({ error: "You've hit your usage limit" })
    expect(parseCodexLine('{"type":"error","message":"stream disconnected"}')).toEqual({
      error: 'stream disconnected'
    })
  })
})

describe('codexAdapter.runTurn', () => {
  it('streams messages and returns the -o file contents; prompt on stdin', async () => {
    const fb = fakeBinary({ stdoutFile: fx('codex-success.jsonl'), extraJs: WRITE_OUT })
    const r = req(fb.path)
    expect(await codexAdapter.runTurn(r)).toEqual({ ok: true, text: 'FROM FILE' })
    expect(r.chunks.join('')).toBe('First part\n\nFinal part')
    const call = fb.calls()[0]
    expect(call.stdin).toBe('PROMPT-TEXT')
    expect(call.argv.join(' ')).not.toContain('PROMPT-TEXT')
    expect(existsSync(call.argv[call.argv.indexOf('-o') + 1])).toBe(false)
  })
  it('falls back to the last message when -o file is missing', async () => {
    const fb = fakeBinary({ stdoutFile: fx('codex-success.jsonl') })
    expect(await codexAdapter.runTurn(req(fb.path))).toEqual({ ok: true, text: 'Final part' })
  })
  it('turn.failed with usage limit -> usage_limit with partial text', async () => {
    const fb = fakeBinary({ stdoutFile: fx('codex-failed.jsonl'), exitCode: 1 })
    expect(await codexAdapter.runTurn(req(fb.path))).toMatchObject({
      ok: false,
      error: { kind: 'usage_limit' },
      partialText: 'Partial'
    })
  })
  it('a transient error line followed by success is still a success', async () => {
    const out =
      '{"type":"error","message":"Reconnecting... 1/5"}\n{"type":"item.completed","item":{"type":"agent_message","text":"Done"}}\n{"type":"turn.completed"}\n'
    const fb = fakeBinary({ stdout: out })
    expect(await codexAdapter.runTurn(req(fb.path))).toEqual({ ok: true, text: 'Done' })
  })
  it('not logged in on stderr -> not_signed_in', async () => {
    const fb = fakeBinary({ stderr: 'Not logged in', exitCode: 1 })
    expect(await codexAdapter.runTurn(req(fb.path))).toMatchObject({
      ok: false,
      error: { kind: 'not_signed_in' }
    })
  })
  it('folder mode passes -C folder and runs there', async () => {
    const fb = fakeBinary({ stdoutFile: fx('codex-success.jsonl') })
    const folder = join(__dirname, '../../fixtures')
    await codexAdapter.runTurn(req(fb.path, { mode: 'folder', folder, role: 'reviewer' }))
    const call = fb.calls()[0]
    expect(call.cwd).toBe(folder)
    expect(call.argv[call.argv.indexOf('-C') + 1]).toBe(folder)
    expect(call.argv[call.argv.indexOf('-s') + 1]).toBe('read-only')
  })
  it('unwraps an API error given as JSON text inside the message (seen with a real ChatGPT account)', () => {
    const line = JSON.stringify({
      type: 'turn.failed',
      error: {
        message:
          '{\"type\":\"error\",\"status\":400,\"error\":{\"type\":\"invalid_request_error\",\"message\":\"The \'gpt-6.3-astra\' model is not supported when using Codex with a ChatGPT account.\",\"code\":\"model_not_found\",\"subreason\":\"model_not_in_accessible_catalog\"}}'
      }
    })
    expect(parseCodexLine(line)).toEqual({
      error: "The 'gpt-6.3-astra' model is not supported when using Codex with a ChatGPT account."
    })
    expect(
      parseCodexLine(
        JSON.stringify({
          type: 'error',
          message:
            '{\"type\":\"error\",\"status\":400,\"error\":{\"type\":\"invalid_request_error\",\"message\":\"The \'gpt-6.3-astra\' model is not supported when using Codex with a ChatGPT account.\",\"code\":\"model_not_found\",\"subreason\":\"model_not_in_accessible_catalog\"}}'
        })
      )
    ).toEqual({
      error: "The 'gpt-6.3-astra' model is not supported when using Codex with a ChatGPT account."
    })
  })
  it('a model the plan cannot use becomes model_unavailable', async () => {
    const out =
      JSON.stringify({
        type: 'turn.failed',
        error: {
          message:
            '{\"type\":\"error\",\"status\":400,\"error\":{\"type\":\"invalid_request_error\",\"message\":\"The \'gpt-6.3-astra\' model is not supported when using Codex with a ChatGPT account.\",\"code\":\"model_not_found\",\"subreason\":\"model_not_in_accessible_catalog\"}}'
        }
      }) + '\n'
    const fb = fakeBinary({ stdout: out, exitCode: 1 })
    expect(await codexAdapter.runTurn(req(fb.path))).toMatchObject({
      ok: false,
      error: { kind: 'model_unavailable' }
    })
  })
})
