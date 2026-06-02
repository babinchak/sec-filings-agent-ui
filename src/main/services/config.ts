import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { parse as parseDotenv } from 'dotenv'
import { getSecret, setSecrets } from './secrets'
import { SECRET_KEYS } from '../../shared/ipc'

// Non-secret app configuration (engine dir) persisted to userData/config.json,
// plus the EDGAR identity / User-Agent derivation and the .env importer.

const DEFAULT_ENGINE_DIR = 'C:/Users/conne/dev/sec-filings-agent'
const DEFAULT_EDGAR_IDENTITY = 'Conner Babinchak <connerbabs@gmail.com>'

/** Default sidecar interpreter = the uv-provisioned venv under <cwd>/sidecar. */
function defaultPythonPath(): string {
  return join(process.cwd(), 'sidecar', '.venv', 'Scripts', 'python.exe')
}

interface AppConfig {
  engineDir: string
  /** Optional override for the Python sidecar interpreter (defaults to the venv). */
  pythonPath?: string
}

function configPath(): string {
  return join(app.getPath('userData'), 'config.json')
}

function readConfig(): AppConfig {
  const path = configPath()
  if (existsSync(path)) {
    try {
      const parsed = JSON.parse(readFileSync(path, 'utf-8')) as Partial<AppConfig>
      if (parsed && typeof parsed.engineDir === 'string' && parsed.engineDir) {
        const config: AppConfig = { engineDir: parsed.engineDir }
        if (typeof parsed.pythonPath === 'string' && parsed.pythonPath) {
          config.pythonPath = parsed.pythonPath
        }
        return config
      }
    } catch {
      // fall through to default
    }
  }
  return { engineDir: DEFAULT_ENGINE_DIR }
}

function writeConfig(config: AppConfig): void {
  writeFileSync(configPath(), JSON.stringify(config, null, 2), 'utf-8')
}

/** The configured engine directory (the sibling Python repo). */
export function getEngineDir(): string {
  return readConfig().engineDir
}

/** Persist the engine directory (preserving any configured python path). */
export function setEngineDir(dir: string): void {
  const current = readConfig()
  writeConfig({ ...current, engineDir: dir || DEFAULT_ENGINE_DIR })
}

/** The configured Python sidecar interpreter, or the default venv path when unset. */
export function getPythonPath(): string {
  return readConfig().pythonPath || defaultPythonPath()
}

/** Persist the Python sidecar interpreter path. Empty value resets to the default. */
export function setPythonPath(path: string): void {
  const current = readConfig()
  const next: AppConfig = { ...current }
  if (path && path.trim()) {
    next.pythonPath = path
  } else {
    delete next.pythonPath
  }
  writeConfig(next)
}

/** The configured EDGAR identity ("Name <email>"), or "" when the user has not set one. */
export function getEdgarIdentity(): string {
  const stored = getSecret('EDGAR_IDENTITY')
  return stored && stored.trim() ? stored : ''
}

/**
 * The User-Agent header value sent on every EDGAR request. Falls back to the
 * locked default so requests always carry an identifying User-Agent even when
 * the user has not configured their own identity.
 */
export function getEdgarUserAgent(): string {
  return getEdgarIdentity() || DEFAULT_EDGAR_IDENTITY
}

/**
 * Import known keys from a .env file (defaults to engineDir/.env) into the
 * encrypted secret store. Returns the names of the keys that were imported.
 */
export function importEnv(path?: string): { imported: string[] } {
  const envPath = path && path.trim() ? path : join(getEngineDir(), '.env')
  if (!existsSync(envPath)) return { imported: [] }
  let parsed: Record<string, string>
  try {
    parsed = parseDotenv(readFileSync(envPath, 'utf-8'))
  } catch {
    return { imported: [] }
  }
  const toStore: Record<string, string> = {}
  for (const key of SECRET_KEYS) {
    const value = parsed[key]
    if (typeof value === 'string' && value.trim()) toStore[key] = value
  }
  const imported = setSecrets(toStore)
  return { imported }
}
