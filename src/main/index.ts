import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { IpcChannels } from '../shared/ipc'
import { getKeyStatus, setSecret } from './services/secrets'
import {
  getEdgarIdentity,
  getEngineDir,
  setEngineDir,
  getPythonPath,
  setPythonPath,
  importEnv
} from './services/config'
import * as financebench from './services/financebench'
import * as edgar from './services/edgar'
import * as sidecar from './services/sidecar'
import * as edgarLive from './services/edgarLive'
import * as compute from './services/compute'
import * as retrieval from './services/retrieval'
import * as agent from './services/agent'
import type {
  FilingRef,
  StatementKind,
  RetrievalQueryMode,
  RetrievalJudgeRequest,
  AgentAskRequest
} from '../shared/ipc'

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 832,
    minWidth: 940,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  // External links open in the OS browser; in-app navigation is denied.
  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function registerIpcHandlers(): void {
  // --- app / config / secrets -------------------------------------------
  ipcMain.handle(IpcChannels.app.getKeyStatus, () => getKeyStatus())
  ipcMain.handle(IpcChannels.app.getEdgarIdentity, () => getEdgarIdentity())
  ipcMain.handle(IpcChannels.app.getEngineDir, () => getEngineDir())
  ipcMain.handle(IpcChannels.app.setEngineDir, (_e, dir: string) => setEngineDir(dir))
  ipcMain.handle(IpcChannels.app.getPythonPath, () => getPythonPath())
  ipcMain.handle(IpcChannels.app.setPythonPath, (_e, path: string) => setPythonPath(path))
  ipcMain.handle(IpcChannels.app.setSecret, (_e, key: string, value: string) =>
    setSecret(key, value)
  )
  ipcMain.handle(IpcChannels.app.importEnv, (_e, path?: string) => importEnv(path))

  // --- financebench ------------------------------------------------------
  ipcMain.handle(IpcChannels.financebench.list, (_e, opts?: { refresh?: boolean }) =>
    financebench.list(opts)
  )
  ipcMain.handle(IpcChannels.financebench.curatedIds, () => financebench.curatedIds())
  ipcMain.handle(IpcChannels.financebench.curatedDetail, (_e, id: string) =>
    financebench.curatedDetail(id)
  )
  ipcMain.handle(IpcChannels.financebench.source, () => financebench.source())

  // --- edgar -------------------------------------------------------------
  ipcMain.handle(IpcChannels.edgar.search, (_e, query: string) => edgar.searchCompanies(query))
  ipcMain.handle(
    IpcChannels.edgar.listFilings,
    (_e, opts: { cik: string; forms?: string[]; limit?: number }) => edgar.listFilings(opts)
  )
  ipcMain.handle(IpcChannels.edgar.filingDocs, (_e, opts: { cik: string; accession: string }) =>
    edgar.getFilingDocuments(opts)
  )

  // --- python sidecar lifecycle -----------------------------------------
  ipcMain.handle(IpcChannels.sidecar.status, () => sidecar.getSidecarStatus())
  ipcMain.handle(IpcChannels.sidecar.start, () => sidecar.startSidecar())
  ipcMain.handle(IpcChannels.sidecar.stop, () => sidecar.stopSidecar())

  // --- edgar live (edgartools via the sidecar) ---------------------------
  ipcMain.handle(IpcChannels.edgarLive.listFilings, (_e, ref: FilingRef & { years?: number[] }) =>
    edgarLive.listFilings(ref)
  )
  ipcMain.handle(IpcChannels.edgarLive.resolveFiling, (_e, ref: FilingRef) =>
    edgarLive.resolveFiling(ref)
  )
  ipcMain.handle(IpcChannels.edgarLive.metadata, (_e, ref: FilingRef) => edgarLive.metadata(ref))
  ipcMain.handle(IpcChannels.edgarLive.renderSummary, (_e, ref: FilingRef) =>
    edgarLive.renderSummary(ref)
  )
  ipcMain.handle(IpcChannels.edgarLive.sections, (_e, ref: FilingRef) => edgarLive.sections(ref))
  ipcMain.handle(IpcChannels.edgarLive.items, (_e, ref: FilingRef) => edgarLive.items(ref))
  ipcMain.handle(IpcChannels.edgarLive.item, (_e, ref: FilingRef & { label: string }) =>
    edgarLive.item(ref)
  )
  ipcMain.handle(IpcChannels.edgarLive.structure, (_e, ref: FilingRef) => edgarLive.structure(ref))
  ipcMain.handle(IpcChannels.edgarLive.grep, (_e, ref: FilingRef & { query: string }) =>
    edgarLive.grep(ref)
  )
  ipcMain.handle(
    IpcChannels.edgarLive.financials,
    (_e, ref: FilingRef & { statement: StatementKind }) => edgarLive.financials(ref)
  )
  ipcMain.handle(IpcChannels.edgarLive.lineItemMargin, (_e, ref: FilingRef) =>
    edgarLive.lineItemMargin(ref)
  )
  ipcMain.handle(IpcChannels.edgarLive.totals, (_e, ref: FilingRef) => edgarLive.totals(ref))
  ipcMain.handle(
    IpcChannels.edgarLive.xbrlQuery,
    (
      _e,
      ref: FilingRef & {
        concept?: string
        label?: string
        exact?: boolean
        dimension?: string
        periodEnd?: string
      }
    ) => edgarLive.xbrlQuery(ref)
  )
  ipcMain.handle(IpcChannels.edgarLive.chunkStats, (_e, ref: FilingRef) =>
    edgarLive.chunkStats(ref)
  )
  ipcMain.handle(IpcChannels.edgarLive.tableMarkdown, (_e, ref: FilingRef) =>
    edgarLive.tableMarkdown(ref)
  )
  ipcMain.handle(IpcChannels.edgarLive.listTables, (_e, ref: FilingRef) =>
    edgarLive.listTables(ref)
  )
  ipcMain.handle(
    IpcChannels.edgarLive.describeTable,
    (_e, ref: FilingRef & { tableId: string; sampleRows?: number }) => edgarLive.describeTable(ref)
  )
  ipcMain.handle(IpcChannels.edgarLive.fetchTable, (_e, ref: FilingRef & { tableId: string }) =>
    edgarLive.fetchTable(ref)
  )
  ipcMain.handle(IpcChannels.edgarLive.context, (_e, ref: FilingRef) => edgarLive.context(ref))
  ipcMain.handle(
    IpcChannels.edgarLive.search,
    (_e, opts: { query: string; forms?: string; limit?: number }) => edgarLive.search(opts)
  )

  // --- compute (deterministic expression evaluator) ----------------------
  ipcMain.handle(
    IpcChannels.compute.evaluate,
    (_e, input: { expression: string; bindings?: Record<string, number> }) =>
      compute.evaluate(input)
  )
  ipcMain.handle(IpcChannels.compute.functions, () => compute.functions())

  // --- retrieval (our own hybrid retrieval stack) ------------------------
  ipcMain.handle(IpcChannels.retrieval.status, () => retrieval.status())
  ipcMain.handle(IpcChannels.retrieval.listIndexes, () => retrieval.listIndexes())
  ipcMain.handle(IpcChannels.retrieval.buildIndex, (_e, ref: FilingRef & { rebuild?: boolean }) =>
    retrieval.buildIndex(ref)
  )
  ipcMain.handle(IpcChannels.retrieval.deleteIndex, (_e, ref: FilingRef) =>
    retrieval.deleteIndex(ref)
  )
  ipcMain.handle(
    IpcChannels.retrieval.search,
    (
      _e,
      req: FilingRef & {
        query: string
        topK?: number
        candidateK?: number
        rrfK?: number
        denseWeight?: number
        lexicalWeight?: number
        queryMode?: RetrievalQueryMode
        rerank?: boolean
        rerankModel?: string
      }
    ) => retrieval.search(req)
  )
  ipcMain.handle(
    IpcChannels.retrieval.chunks,
    (_e, ref: FilingRef & { item?: string; limit?: number; offset?: number }) =>
      retrieval.chunks(ref)
  )
  ipcMain.handle(IpcChannels.retrieval.embedQuery, (_e, input: { query: string }) =>
    retrieval.embedQuery(input)
  )
  ipcMain.handle(
    IpcChannels.retrieval.transformQuery,
    (_e, input: { query: string; mode: 'rewrite' | 'hyde' }) => retrieval.transformQuery(input)
  )
  ipcMain.handle(IpcChannels.retrieval.judge, (_e, req: RetrievalJudgeRequest) =>
    retrieval.judge(req)
  )

  // --- agent (the e2e finance agent loop) --------------------------------
  ipcMain.handle(IpcChannels.agent.status, () => agent.status())
  ipcMain.handle(IpcChannels.agent.ask, (_e, req: AgentAskRequest) => agent.ask(req))
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.electron')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  registerIpcHandlers()

  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Never orphan the Python sidecar: kill it as the app tears down.
app.on('will-quit', () => {
  sidecar.stopSidecar()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
