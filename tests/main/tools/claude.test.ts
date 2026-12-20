import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { claudeAdapter, claudeArgs, parseClaudeLine } from '../../../src/main/tools/claude'
import type { TurnRequest } from '../../../src/main/tools/types'
import { fakeBinary } from '../../helpers/fakeBinary'

const fx = (n: string): string => join(__dirname, '../../fixtures', n)
const base = [
  '-p',
  '--output-format',
  'stream-json',
  '--verbose',
  '--include-partial-messages',
  '--no-session-persistence',
  '--strict-mcp-config'
]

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

describe('claudeArgs', () => {
  it('discussion mode has no tools', () => {
    expect(claudeArgs({ role: 'lead', mode: 'discussion', extraArgs: [] })).toEqual([
      ...base,
      '--tools',
      '',
      '--permission-mode',
      'dontAsk'
    ])
    expect(claudeArgs({ role: 'reviewer', mode: 'discussion', extraArgs: [] })).toEqual([
      ...base,
      '--tools',
      '',
      '--permission-mode',
      'dontAsk'
    ])
  })
  it('folder lead can edit, no shell', () => {
    expect(claudeArgs({ role: 'lead', mode: 'folder', extraArgs: [] })).toEqual([
      ...base,
      '--tools',
      'Read,Edit,Write,Glob,Grep',
      '--permission-mode',
      'acceptEdits'
    ])
  })
  it('folder reviewer is read-only and extra args go last', () => {
    expect(
      claudeArgs({ role: 'reviewer', mode: 'folder', extraArgs: ['--effort', 'high'] })
    ).toEqual([
      ...base,
      '--tools',
      'Read,Glob,Grep',
      '--permission-mode',
      'dontAsk',
      '--effort',
      'high'
    ])
  })
  it('never uses --bare', () => {
    expect(claudeArgs({ role: 'lead', mode: 'folder', extraArgs: [] })).not.toContain('--bare')
  })
})

describe('parseClaudeLine', () => {
  it('reads text deltas', () => {
    expect(
      parseClaudeLine(
        '{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"Hi"}}}'
      )
    ).toEqual({ delta: 'Hi' })
  })
  it('reads the final result', () => {
    expect(
      parseClaudeLine('{"type":"result","subtype":"success","is_error":false,"result":"Done"}')
    ).toEqual({ final: 'Done' })
  })
  it('reads error results', () => {
    expect(
      parseClaudeLine(
        '{"type":"result","subtype":"success","is_error":true,"result":"Claude usage limit reached"}'
      )
    ).toEqual({ error: 'Claude usage limit reached' })
    expect(
      parseClaudeLine('{"type":"result","subtype":"error_max_turns","is_error":false}')
    ).toEqual({ error: 'error_max_turns' })
  })
  it('flags message starts and ignores junk', () => {
    expect(parseClaudeLine('{"type":"stream_event","event":{"type":"message_start"}}')).toEqual({
      messageStart: true
    })
    expect(parseClaudeLine('not json')).toEqual({})
    expect(parseClaudeLine('{"type":"assistant","message":{}}')).toEqual({})
  })
})

describe('claudeAdapter.runTurn', () => {
  it('streams deltas, returns final text, prompt on stdin only', async () => {
    const fb = fakeBinary({ stdoutFile: fx('claude-success.jsonl') })
    const r = req(fb.path)
    const res = await claudeAdapter.runTurn(r)
    expect(res).toEqual({ ok: true, text: 'Hello world' })
    expect(r.chunks.join('')).toBe('Hello world')
    const call = fb.calls()[0]
    expect(call.stdin).toBe('PROMPT-TEXT')
    expect(call.argv.join(' ')).not.toContain('PROMPT-TEXT')
  })
  it('maps usage limit to an error with partial text', async () => {
    const fb = fakeBinary({ stdoutFile: fx('claude-limit.jsonl'), exitCode: 1 })
    const res = await claudeAdapter.runTurn(req(fb.path))
    expect(res).toMatchObject({ ok: false, error: { kind: 'usage_limit' }, partialText: 'Partial' })
  })
  it('non-zero exit without a result line is classified from stderr', async () => {
    const fb = fakeBinary({ stderr: 'Not logged in · Please run /login', exitCode: 1 })
    const res = await claudeAdapter.runTurn(req(fb.path))
    expect(res).toMatchObject({ ok: false, error: { kind: 'not_signed_in' } })
    const fb2 = fakeBinary({ stderr: 'kaboom', exitCode: 2 })
    expect(await claudeAdapter.runTurn(req(fb2.path))).toMatchObject({
      ok: false,
      error: { kind: 'crashed' }
    })
  })
  it('missing binary -> not_installed', async () => {
    expect(await claudeAdapter.runTurn(req('/no/such/claude'))).toMatchObject({
      ok: false,
      error: { kind: 'not_installed' }
    })
  })
  it('discussion mode runs in a fresh temp dir that is removed afterwards', async () => {
    const fb = fakeBinary({ stdoutFile: fx('claude-success.jsonl') })
    await claudeAdapter.runTurn(req(fb.path))
    const cwd = fb.calls()[0].cwd
    expect(cwd).toMatch(/co-agents-/)
    expect(existsSync(cwd)).toBe(false)
  })
  it('folder mode runs in the folder', async () => {
    const fb = fakeBinary({ stdoutFile: fx('claude-success.jsonl') })
    const folder = join(__dirname, '../../fixtures')
    await claudeAdapter.runTurn(req(fb.path, { mode: 'folder', folder }))
    expect(fb.calls()[0].cwd).toBe(folder)
    expect(existsSync(folder)).toBe(true)
  })
  it('timeout and stop map to timeout and stopped', async () => {
    const slow = fakeBinary({ extraJs: 'setTimeout(()=>{}, 10000)' })
    expect(await claudeAdapter.runTurn(req(slow.path, { timeoutMs: 200 }))).toMatchObject({
      ok: false,
      error: { kind: 'timeout' }
    })
    const ac = new AbortController()
    setTimeout(() => ac.abort(), 150)
    expect(await claudeAdapter.runTurn(req(slow.path, { signal: ac.signal }))).toMatchObject({
      ok: false,
      error: { kind: 'stopped' }
    })
  })
  it('an empty result keeps the streamed text', async () => {
    const out =
      '{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"Streamed"}}}\n{"type":"result","subtype":"success","is_error":false,"result":""}\n'
    const fb = fakeBinary({ stdout: out })
    expect(await claudeAdapter.runTurn(req(fb.path))).toEqual({ ok: true, text: 'Streamed' })
  })
})
