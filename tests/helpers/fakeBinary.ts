import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export interface FakeCall {
  argv: string[]
  stdin: string
  cwd: string
}

/**
 * Writes an executable node script standing in for a CLI. It records argv, stdin and cwd,
 * prints `stdoutFile` (if any), runs `extraJs` (with `argv` and `stdin` in scope), writes
 * `stderr`, then exits with `exitCode`.
 */
export function fakeBinary(opts: {
  stdoutFile?: string
  stdout?: string
  stderr?: string
  exitCode?: number
  extraJs?: string
}): { path: string; calls(): FakeCall[] } {
  const dir = mkdtempSync(join(tmpdir(), 'fakebin-'))
  const record = join(dir, 'calls.jsonl')
  writeFileSync(record, '')
  const script = join(dir, 'fake')
  const out = opts.stdoutFile ? readFileSync(opts.stdoutFile, 'utf8') : (opts.stdout ?? '')
  writeFileSync(
    script,
    `#!${process.execPath}
const fs = require('fs')
const argv = process.argv.slice(2)
let stdin = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (c) => (stdin += c))
process.stdin.on('end', () => {
  fs.appendFileSync(${JSON.stringify(record)}, JSON.stringify({ argv, stdin, cwd: process.cwd() }) + '\\n')
  process.stdout.write(${JSON.stringify(out)})
  ${opts.extraJs ?? ''}
  process.stderr.write(${JSON.stringify(opts.stderr ?? '')})
  process.exitCode = ${opts.exitCode ?? 0}
})
`
  )
  chmodSync(script, 0o755)
  return {
    path: script,
    calls: () =>
      readFileSync(record, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as FakeCall)
  }
}
