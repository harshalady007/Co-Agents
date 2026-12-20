import { BrowserWindow, dialog, ipcMain } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { CHANNELS } from '../shared/api'
import {
  AGENT_LABEL,
  type AgentId,
  type RunConfig,
  type Settings,
  type ToolStatus
} from '../shared/types'
import { createHistoryStore } from './history/store'
import { toMarkdown } from './history/markdown'
import { parseExtraArgs, RunManager } from './runManager'
import { unsafeExtraArgs } from './safety'
import { loadSettings, saveSettings } from './settings'
import { claudeAdapter } from './tools/claude'
import { codexAdapter } from './tools/codex'
import { getToolStatus } from './tools/detect'
import { openLogin } from './tools/login'
import { startTracking } from './workspace/changes'

function isAgent(a: unknown): a is AgentId {
  return a === 'claude' || a === 'codex'
}

function asConfig(c: unknown): RunConfig {
  const r = (c ?? {}) as Record<string, unknown>
  if (
    typeof r.task !== 'string' ||
    !isAgent(r.lead) ||
    (r.mode !== 'discussion' && r.mode !== 'folder')
  ) {
    throw new Error('Invalid task settings')
  }
  return {
    task: r.task,
    mode: r.mode,
    folder: r.mode === 'folder' && typeof r.folder === 'string' ? r.folder : undefined,
    lead: r.lead,
    maxRounds: typeof r.maxRounds === 'number' ? r.maxRounds : 3
  }
}

function safeFileName(task: string): string {
  const base = task
    .trim()
    .split(/\r?\n/)[0]
    .slice(0, 60)
    .replace(/[^\p{L}\p{N} _-]+/gu, '')
    .trim()
  return `${base || 'co-agents-task'}.md`
}

export function registerIpc(
  userData: string,
  getWindow: () => BrowserWindow | undefined
): RunManager {
  const settingsFile = join(userData, 'settings.json')
  const history = createHistoryStore(join(userData, 'history'))
  const settings = (): Promise<Settings> => loadSettings(settingsFile)
  const getStatuses = async (): Promise<Record<AgentId, ToolStatus>> => {
    const s = await settings()
    const [claude, codex] = await Promise.all([
      getToolStatus('claude', s),
      getToolStatus('codex', s)
    ])
    return { claude, codex }
  }

  const manager = new RunManager({
    history,
    settings,
    adapters: { claude: claudeAdapter, codex: codexAdapter },
    getStatuses,
    startTracking,
    send: (e) => {
      const win = getWindow()
      if (win && !win.isDestroyed() && !win.webContents.isDestroyed())
        win.webContents.send(CHANNELS.event, e)
    }
  })

  // Runs left 'running' by a crash or forced quit can never finish now.
  void history.recoverInterrupted().catch((err) => console.error('History recovery failed', err))

  ipcMain.handle(CHANNELS.status, () => getStatuses())
  ipcMain.handle(CHANNELS.login, async (_e, agent: unknown) => {
    if (!isAgent(agent)) throw new Error('Unknown AI')
    return openLogin(agent, await settings())
  })
  ipcMain.handle(CHANNELS.pickFolder, async () => {
    const win = getWindow()
    const opts = {
      title: 'Choose the folder the AIs may work in',
      properties: ['openDirectory' as const, 'createDirectory' as const]
    }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0]
  })
  ipcMain.handle(CHANNELS.start, (_e, config: unknown) => manager.start(asConfig(config)))
  ipcMain.handle(CHANNELS.stop, (_e, id: unknown) => {
    if (typeof id === 'string') manager.stop(id)
  })
  ipcMain.handle(CHANNELS.list, () => history.list())
  ipcMain.handle(CHANNELS.get, (_e, id: unknown) =>
    typeof id === 'string' ? history.get(id) : undefined
  )
  ipcMain.handle(CHANNELS.remove, (_e, id: unknown) =>
    typeof id === 'string' ? history.remove(id) : undefined
  )
  ipcMain.handle(CHANNELS.export, async (_e, id: unknown) => {
    if (typeof id !== 'string') return false
    const record = await history.get(id)
    if (!record) return false
    const win = getWindow()
    const opts = {
      title: 'Export as Markdown',
      defaultPath: safeFileName(record.task),
      filters: [{ name: 'Markdown', extensions: ['md'] }]
    }
    const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
    if (res.canceled || !res.filePath) return false
    await writeFile(res.filePath, toMarkdown(record), 'utf8')
    return true
  })
  ipcMain.handle(CHANNELS.getSettings, () => settings())
  ipcMain.handle(CHANNELS.saveSettings, (_e, s: unknown) => {
    const next = s as Settings
    for (const [agent, text] of [
      ['claude', next.claudeExtraArgs],
      ['codex', next.codexExtraArgs]
    ] as const) {
      const bad = unsafeExtraArgs(agent, parseExtraArgs(text ?? ''))
      if (bad.length) {
        throw new Error(
          `These ${AGENT_LABEL[agent]} options aren't allowed because they change what it may do: ${bad.join(', ')}`
        )
      }
    }
    return saveSettings(settingsFile, next)
  })
  return manager
}
