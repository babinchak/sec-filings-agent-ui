import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { SECRET_KEYS } from '../../shared/ipc'

// Encrypted secret store. Secrets live ONLY in main; the renderer only ever
// learns which keys are set (getKeyStatus) plus non-secret derived values
// (e.g. the EDGAR identity). When safeStorage is available the on-disk file
// is OS-encrypted; otherwise we fall back to base64 plaintext and flag it.

interface SecretsFile {
  encrypted: boolean
  // when encrypted: base64 of safeStorage ciphertext; otherwise base64 plaintext
  values: Record<string, string>
}

function filePath(): string {
  return join(app.getPath('userData'), 'secrets.json.enc')
}

function canEncrypt(): boolean {
  try {
    return safeStorage.isEncryptionAvailable()
  } catch {
    return false
  }
}

function readFile(): SecretsFile {
  const path = filePath()
  if (!existsSync(path)) return { encrypted: canEncrypt(), values: {} }
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf-8')) as SecretsFile
    if (parsed && typeof parsed === 'object' && parsed.values) return parsed
  } catch {
    // corrupt file -> start fresh rather than crash
  }
  return { encrypted: canEncrypt(), values: {} }
}

function writeFile(data: SecretsFile): void {
  writeFileSync(filePath(), JSON.stringify(data, null, 2), 'utf-8')
}

function encodeValue(plain: string, encrypted: boolean): string {
  if (encrypted) return safeStorage.encryptString(plain).toString('base64')
  return Buffer.from(plain, 'utf-8').toString('base64')
}

function decodeValue(stored: string, encrypted: boolean): string {
  const buf = Buffer.from(stored, 'base64')
  if (encrypted) return safeStorage.decryptString(buf)
  return buf.toString('utf-8')
}

/** Read a single secret, or null if unset/undecryptable. */
export function getSecret(key: string): string | null {
  const file = readFile()
  const stored = file.values[key]
  if (stored === undefined) return null
  try {
    return decodeValue(stored, file.encrypted)
  } catch {
    return null
  }
}

/** Persist a single secret (encrypted when possible). Empty value clears it. */
export function setSecret(key: string, value: string): void {
  const encrypted = canEncrypt()
  const file = readFile()
  // if the encryption mode changed since last write, re-key the whole file
  file.encrypted = encrypted
  if (value === '') {
    delete file.values[key]
  } else {
    file.values[key] = encodeValue(value, encrypted)
  }
  writeFile(file)
}

/** Persist many secrets at once (single disk write). Returns the keys written. */
export function setSecrets(map: Record<string, string>): string[] {
  const encrypted = canEncrypt()
  const file = readFile()
  file.encrypted = encrypted
  const written: string[] = []
  for (const [key, value] of Object.entries(map)) {
    if (value === undefined || value === null) continue
    if (value === '') {
      delete file.values[key]
    } else {
      file.values[key] = encodeValue(value, encrypted)
      written.push(key)
    }
  }
  writeFile(file)
  return written
}

/** Which of the known secret keys currently have a non-empty value set. */
export function getKeyStatus(): Record<string, boolean> {
  const file = readFile()
  const status: Record<string, boolean> = {}
  for (const key of SECRET_KEYS) {
    status[key] = Boolean(file.values[key])
  }
  return status
}

/** True when secrets are stored OS-encrypted (false = plaintext fallback). */
export function isEncryptionAvailable(): boolean {
  return canEncrypt()
}
