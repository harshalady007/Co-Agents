import { app, BrowserWindow, shell } from 'electron'
import { join } from 'path'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { registerIpc } from './ipc'
import type { RunManager } from './runManager'
import { isAllowedNavigation } from './safety'
import { augmentPath } from './tools/detect'

// Apps started from a Dock or menu get a minimal PATH; the CLIs (and the node they run on) live elsewhere.
process.env.PATH = augmentPath(process.env, process.platform)

let mainWindow: BrowserWindow | undefined
let manager: RunManager | undefined

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 560,
    show: false,
    title: 'Co-Agents',
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  mainWindow.on('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    mainWindow = undefined
    // On macOS the app outlives its window; a new window couldn't see or stop this run.
    void manager?.stopAll()
  })
  // Only the app itself may load in the window: a dropped file or link must never replace it,
  // because the page would get the app's full API.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url, is.dev ? process.env['ELECTRON_RENDERER_URL'] : undefined))
      event.preventDefault()
  })
  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (/^https:\/\//.test(details.url)) shell.openExternal(details.url)
    return { action: 'deny' }
  })
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.coagents.app')
  app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))

  const runs = registerIpc(app.getPath('userData'), () => mainWindow)
  manager = runs

  // Stop running tools and save the run before quitting.
  let quitting = false
  app.on('before-quit', (event) => {
    if (quitting || !runs.isRunning()) return
    event.preventDefault()
    quitting = true
    runs.stopAll().finally(() => app.quit())
  })

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
