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
    getPythonPath: () => ipcRenderer.invoke(IpcChannels.app.getPythonPath),
    setPythonPath: (path) => ipcRenderer.invoke(IpcChannels.app.setPythonPath, path),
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
  },
  sidecar: {
    status: () => ipcRenderer.invoke(IpcChannels.sidecar.status),
    start: () => ipcRenderer.invoke(IpcChannels.sidecar.start),
    stop: () => ipcRenderer.invoke(IpcChannels.sidecar.stop)
  },
  edgarLive: {
    listFilings: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.listFilings, ref),
    resolveFiling: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.resolveFiling, ref),
    metadata: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.metadata, ref),
    renderSummary: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.renderSummary, ref),
    sections: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.sections, ref),
    items: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.items, ref),
    item: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.item, ref),
    structure: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.structure, ref),
    grep: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.grep, ref),
    financials: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.financials, ref),
    lineItemMargin: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.lineItemMargin, ref),
    totals: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.totals, ref),
    xbrlQuery: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.xbrlQuery, ref),
    chunkStats: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.chunkStats, ref),
    tableMarkdown: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.tableMarkdown, ref),
    listTables: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.listTables, ref),
    describeTable: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.describeTable, ref),
    fetchTable: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.fetchTable, ref),
    context: (ref) => ipcRenderer.invoke(IpcChannels.edgarLive.context, ref),
    search: (opts) => ipcRenderer.invoke(IpcChannels.edgarLive.search, opts)
  },
  compute: {
    evaluate: (input) => ipcRenderer.invoke(IpcChannels.compute.evaluate, input),
    functions: () => ipcRenderer.invoke(IpcChannels.compute.functions)
  },
  retrieval: {
    status: () => ipcRenderer.invoke(IpcChannels.retrieval.status),
    listIndexes: () => ipcRenderer.invoke(IpcChannels.retrieval.listIndexes),
    buildIndex: (ref) => ipcRenderer.invoke(IpcChannels.retrieval.buildIndex, ref),
    deleteIndex: (ref) => ipcRenderer.invoke(IpcChannels.retrieval.deleteIndex, ref),
    search: (req) => ipcRenderer.invoke(IpcChannels.retrieval.search, req),
    chunks: (ref) => ipcRenderer.invoke(IpcChannels.retrieval.chunks, ref),
    embedQuery: (input) => ipcRenderer.invoke(IpcChannels.retrieval.embedQuery, input),
    transformQuery: (input) => ipcRenderer.invoke(IpcChannels.retrieval.transformQuery, input),
    judge: (req) => ipcRenderer.invoke(IpcChannels.retrieval.judge, req)
  },
  agent: {
    status: () => ipcRenderer.invoke(IpcChannels.agent.status),
    ask: (req) => ipcRenderer.invoke(IpcChannels.agent.ask, req)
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
