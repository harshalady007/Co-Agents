import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { CHANNELS, type CoAgentsApi } from '../shared/api'
import type { RunEvent } from '../shared/types'

const api: CoAgentsApi = {
  getStatus: () => ipcRenderer.invoke(CHANNELS.status),
  openLogin: (agent) => ipcRenderer.invoke(CHANNELS.login, agent),
  pickFolder: () => ipcRenderer.invoke(CHANNELS.pickFolder),
  startRun: (config) => ipcRenderer.invoke(CHANNELS.start, config),
  stopRun: (id) => ipcRenderer.invoke(CHANNELS.stop, id),
  onRunEvent: (cb) => {
    const listener = (_e: IpcRendererEvent, msg: { runId: string; event: RunEvent }): void =>
      cb(msg.runId, msg.event)
    ipcRenderer.on(CHANNELS.event, listener)
    return () => ipcRenderer.removeListener(CHANNELS.event, listener)
  },
  listHistory: () => ipcRenderer.invoke(CHANNELS.list),
  getRun: (id) => ipcRenderer.invoke(CHANNELS.get, id),
  deleteRun: (id) => ipcRenderer.invoke(CHANNELS.remove, id),
  exportRun: (id) => ipcRenderer.invoke(CHANNELS.export, id),
  getSettings: () => ipcRenderer.invoke(CHANNELS.getSettings),
  saveSettings: (s) => ipcRenderer.invoke(CHANNELS.saveSettings, s)
}

contextBridge.exposeInMainWorld('coAgents', api)
