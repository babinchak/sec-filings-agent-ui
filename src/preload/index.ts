import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import { IpcChannels, type Api } from '../shared/ipc'

// Typed window.api bridge. All external HTTP lives in main behind ipcMain.handle;
// here we only forward to the corresponding channel via ipcRenderer.invoke.
const api: Api = {
  app: {
    getKeyStatus: () => ipcRenderer.invoke(IpcChannels.app.getKeyStatus),
    getEdgarIdentity: () => ipcRenderer.invoke(IpcChannels.app.getEdgarIdentity),
    getEngineDir: () => ipcRenderer.invoke(IpcChannels.app.getEngineDir),
    setEngineDir: (dir) => ipcRenderer.invoke(IpcChannels.app.setEngineDir, dir),
    setSecret: (key, value) => ipcRenderer.invoke(IpcChannels.app.setSecret, key, value),
    importEnv: (path) => ipcRenderer.invoke(IpcChannels.app.importEnv, path)
  },
  financebench: {
    list: (opts) => ipcRenderer.invoke(IpcChannels.financebench.list, opts),
    curatedIds: () => ipcRenderer.invoke(IpcChannels.financebench.curatedIds),
    curatedDetail: (id) => ipcRenderer.invoke(IpcChannels.financebench.curatedDetail, id),
    source: () => ipcRenderer.invoke(IpcChannels.financebench.source)
  },
  edgar: {
    searchCompanies: (query) => ipcRenderer.invoke(IpcChannels.edgar.search, query),
    listFilings: (opts) => ipcRenderer.invoke(IpcChannels.edgar.listFilings, opts),
    getFilingDocuments: (opts) => ipcRenderer.invoke(IpcChannels.edgar.filingDocs, opts)
  }
}

// Use `contextBridge` APIs to expose Electron APIs to the renderer only if
// context isolation is enabled, otherwise just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
