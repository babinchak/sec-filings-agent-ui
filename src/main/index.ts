import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { IpcChannels } from '../shared/ipc'
import { getKeyStatus, setSecret } from './services/secrets'
import { getEdgarIdentity, getEngineDir, setEngineDir, importEnv } from './services/config'
import * as financebench from './services/financebench'
import * as edgar from './services/edgar'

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

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
