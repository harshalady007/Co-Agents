import { describe, expect, it } from 'vitest'
import { childEnv, resolveSpawn, runProcess } from '../../../src/main/tools/process'

const node = process.execPath
const never = new AbortController().signal

describe('resolveSpawn', () => {
  it('runs binaries directly on linux', () => {
    expect(resolveSpawn('/usr/bin/claude', ['-p'], 'linux')).toEqual({
      command: '/usr/bin/claude',
      args: ['-p'],
      shell: false
    })
  })
  it('wraps .cmd shims in cmd.exe with quoting on windows', () => {
    const w = resolveSpawn(
      'C:\\Users\\Ana María\\npm\\codex.cmd',
      ['-o', 'C:\\Temp Dir\\o.txt', ''],
      'win32'
    )
    expect(w.command.toLowerCase()).toMatch(/cmd\.exe$/)
    expect(w.args.join(' ')).toContain('"C:\\Users\\Ana María\\npm\\codex.cmd"')
    expect(w.args.join(' ')).toContain('"C:\\Temp Dir\\o.txt"')
    expect(w.args.join(' ')).toContain('""')
    expect(w.windowsVerbatimArguments).toBe(true)
  })
  it('runs .exe directly on windows', () => {
    expect(resolveSpawn('C:\\bin\\claude.exe', ['-p'], 'win32')).toEqual({
      command: 'C:\\bin\\claude.exe',
      args: ['-p'],
      shell: false
    })
  })
})

describe('runProcess', () => {
  it('streams stdout lines and passes stdin', async () => {
    const lines: string[] = []
    const r = await runProcess({
      binary: node,
      args: [
        '-e',
        "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{process.stdout.write('got:'+d+'\\nsecond')})"
      ],
      cwd: process.cwd(),
      stdin: 'hello',
      timeoutMs: 5000,
      signal: never,
      onLine: (l) => lines.push(l)
    })
    expect(lines).toEqual(['got:hello', 'second'])
    expect(r.exitCode).toBe(0)
  })
  it('timeout kills and reports timedOut', async () => {
    const t0 = Date.now()
    const r = await runProcess({
      binary: node,
      args: ['-e', 'setTimeout(()=>{},10000)'],
      cwd: process.cwd(),
      stdin: '',
      timeoutMs: 200,
      signal: never,
      onLine: () => {}
    })
    expect(r.timedOut).toBe(true)
    expect(Date.now() - t0).toBeLessThan(2000)
  })
  it('abort kills and reports aborted', async () => {
    const ac = new AbortController()
    setTimeout(() => ac.abort(), 100)
    const t0 = Date.now()
    const r = await runProcess({
      binary: node,
      args: ['-e', 'setTimeout(()=>{},10000)'],
      cwd: process.cwd(),
      stdin: '',
      timeoutMs: 5000,
      signal: ac.signal,
      onLine: () => {}
    })
    expect(r.aborted).toBe(true)
    expect(Date.now() - t0).toBeLessThan(2000)
  })
  it('already-aborted signal does not start a long run', async () => {
    const ac = new AbortController()
    ac.abort()
    const r = await runProcess({
      binary: node,
      args: ['-e', 'setTimeout(()=>{},10000)'],
      cwd: process.cwd(),
      stdin: '',
      timeoutMs: 5000,
      signal: ac.signal,
      onLine: () => {}
    })
    expect(r.aborted).toBe(true)
  })
  it('captures stderr and exit code', async () => {
    const r = await runProcess({
      binary: node,
      args: ['-e', "process.stderr.write('boom');process.exit(3)"],
      cwd: process.cwd(),
      stdin: '',
      timeoutMs: 5000,
      signal: never,
      onLine: () => {}
    })
    expect(r.exitCode).toBe(3)
    expect(r.stderr).toContain('boom')
  })
  it('reports a missing binary as spawnError instead of throwing', async () => {
    const r = await runProcess({
      binary: '/no/such/binary',
      args: [],
      cwd: process.cwd(),
      stdin: '',
      timeoutMs: 5000,
      signal: never,
      onLine: () => {}
    })
    expect(r.spawnError).toBeTruthy()
  })
  it('child env drops API keys and puts the tool folder first on PATH', () => {
    const env = childEnv(
      '/home/a/.nvm/versions/node/v22/bin/codex',
      {
        PATH: '/usr/bin',
        ANTHROPIC_API_KEY: 'k',
        ANTHROPIC_AUTH_TOKEN: 't',
        OPENAI_API_KEY: 'o',
        CODEX_API_KEY: 'c',
        HOME: '/home/a'
      },
      'linux'
    )
    expect(env.PATH).toBe('/home/a/.nvm/versions/node/v22/bin:/usr/bin')
    expect(env.ANTHROPIC_API_KEY).toBeUndefined()
    expect(env.ANTHROPIC_AUTH_TOKEN).toBeUndefined()
    expect(env.OPENAI_API_KEY).toBeUndefined()
    expect(env.CODEX_API_KEY).toBeUndefined()
    expect(env.HOME).toBe('/home/a')
  })
  it('runProcess gives the child the cleaned env', async () => {
    process.env.ANTHROPIC_API_KEY = 'secret-test'
    const lines: string[] = []
    try {
      await runProcess({
        binary: node,
        args: ['-e', 'console.log(String(process.env.ANTHROPIC_API_KEY))'],
        cwd: process.cwd(),
        stdin: '',
        timeoutMs: 5000,
        signal: never,
        onLine: (l) => lines.push(l)
      })
    } finally {
      delete process.env.ANTHROPIC_API_KEY
    }
    expect(lines).toEqual(['undefined'])
  })
  it('stop kills grandchildren that hold stdout open', async () => {
    if (process.platform === 'win32') return
    const ac = new AbortController()
    setTimeout(() => ac.abort(), 100)
    const t0 = Date.now()
    const r = await runProcess({
      binary: '/bin/sh',
      args: ['-c', 'sleep 30 & sleep 30'],
      cwd: process.cwd(),
      stdin: '',
      timeoutMs: 10000,
      signal: ac.signal,
      onLine: () => {}
    })
    expect(r.aborted).toBe(true)
    expect(Date.now() - t0).toBeLessThan(3000)
  })
})
