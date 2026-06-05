import { ChildProcess, spawn } from 'child_process'
import { randomBytes } from 'crypto'
import { existsSync } from 'fs'
import { createServer } from 'net'
import { join } from 'path'
import type { SidecarStatus } from '../../shared/ipc'
import { getEdgarUserAgent, getPythonPath } from './config'
import { getSecret } from './secrets'

// Owns the lifecycle of the local Python (FastAPI/uvicorn) sidecar plus the
// token-guarded loopback HTTP proxy main uses to reach it. The renderer never
// touches the sidecar directly: it goes renderer -> IPC -> main -> here.
//
// The sidecar is a persistent server bound to 127.0.0.1 on a port we pick.
// We pass SIDECAR_TOKEN (random hex) and EDGAR_IDENTITY ("Name <email>") via
// the child env; the port is a uvicorn CLI flag. Every /edgar/* call carries
// the X-Sidecar-Token header. GET /health is token-exempt and reports
// readiness + the installed edgartools version + the identity in use.

const HEALTH_POLL_INTERVAL_MS = 400
const HEALTH_TIMEOUT_MS = 40_000
const STDERR_TAIL_BYTES = 4096

// --- mutable process/state singletons --------------------------------------

let child: ChildProcess | null = null
let token = ''
let stderrTail = ''
let stdoutTail = ''

// Monotonic launch generation. Bumped on every doStart() and every
// stopChild()/stopSidecar(). An in-flight doStart() captures its generation and
// bails before any status write once it no longer matches `launchGen`, so a
// killed/aborted launch's poll loop can't resurrect 'error' over the user's
// 'stopped' (the stop-during-start race).
let launchGen = 0

let status: SidecarStatus = {
  state: 'stopped',
  port: null,
  pythonPath: null,
  edgartoolsVersion: null,
  edgarIdentity: null,
  error: null
}

// In-flight start, so concurrent ensureReady()/startSidecar() callers all await
// the same attempt instead of racing to double-spawn.
let startPromise: Promise<SidecarStatus> | null = null

// --- helpers ----------------------------------------------------------------

/** Pick a free loopback port by binding to :0 and reading what the OS assigned. */
function pickFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (address && typeof address === 'object') {
        const { port } = address
        server.close(() => resolve(port))
      } else {
        server.close(() => reject(new Error('Could not determine a free loopback port')))
      }
    })
  })
}

/** Append to a rolling tail buffer, keeping only the last STDERR_TAIL_BYTES. */
function appendTail(tail: string, chunk: string): string {
  const combined = tail + chunk
  return combined.length > STDERR_TAIL_BYTES ? combined.slice(-STDERR_TAIL_BYTES) : combined
}

interface HealthResponse {
  status?: string
  edgartoolsVersion?: string
  edgarIdentity?: string
}

/** GET /health once; resolves the parsed body on 200, null otherwise. */
async function probeHealth(port: number): Promise<HealthResponse | null> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`)
    if (!res.ok) return null
    return (await res.json()) as HealthResponse
  } catch {
    return null
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** True while the spawned child is still alive (not exited/killed). */
function isChildAlive(): boolean {
  return child !== null && child.exitCode === null && !child.killed
}

// --- public API -------------------------------------------------------------

/** The current sidecar status snapshot (a fresh copy so callers can't mutate it). */
export function getSidecarStatus(): SidecarStatus {
  return { ...status }
}

/**
 * Spawn the sidecar and poll /health until ready. Idempotent: if a start is
 * already in flight, or the sidecar is already ready, returns the current
 * status without double-spawning.
 */
export function startSidecar(): Promise<SidecarStatus> {
  if (status.state === 'ready' && isChildAlive()) {
    return Promise.resolve(getSidecarStatus())
  }
  if (startPromise) return startPromise
  startPromise = doStart().finally(() => {
    startPromise = null
  })
  return startPromise
}

async function doStart(): Promise<SidecarStatus> {
  const myGen = ++launchGen
  const pythonPath = getPythonPath()
  const edgarIdentity = getEdgarUserAgent()

  if (!existsSync(pythonPath)) {
    status = {
      state: 'error',
      port: null,
      pythonPath,
      edgartoolsVersion: null,
      edgarIdentity,
      error: `Python sidecar interpreter not found at ${pythonPath}. Run \`uv sync\` in the sidecar folder or set the path in Settings.`
    }
    return getSidecarStatus()
  }

  let port: number
  try {
    port = await pickFreePort()
  } catch (err) {
    status = {
      state: 'error',
      port: null,
      pythonPath,
      edgartoolsVersion: null,
      edgarIdentity,
      error: err instanceof Error ? err.message : String(err)
    }
    return getSidecarStatus()
  }

  token = randomBytes(24).toString('hex')
  stderrTail = ''
  stdoutTail = ''
  const sidecarDir = join(process.cwd(), 'sidecar')

  status = {
    state: 'starting',
    port,
    pythonPath,
    edgartoolsVersion: null,
    edgarIdentity,
    error: null
  }

  // Held in a box so the async stdout/exit/error callbacks can mutate it without
  // TypeScript's control-flow analysis narrowing it to `null` after the spawn.
  const fault: { error: Error | null; exitedEarly: boolean } = {
    error: null,
    exitedEarly: false
  }
  const setSpawnError = (err: unknown): void => {
    fault.error = err instanceof Error ? err : new Error(String(err))
  }

  try {
    child = spawn(
      pythonPath,
      ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', String(port)],
      {
        cwd: sidecarDir,
        env: {
          ...process.env,
          SIDECAR_TOKEN: token,
          EDGAR_IDENTITY: edgarIdentity,
          // Our own retrieval stack embeds with Voyage and reranks with Voyage;
          // query rewrite + HyDE use Anthropic. The keys live in main's encrypted
          // store; pass them via the child env only (never logged), so the renderer
          // and the sidecar's HTTP surface never see the raw keys.
          VOYAGE_API_KEY: getSecret('VOYAGE_API_KEY') ?? '',
          ANTHROPIC_API_KEY: getSecret('ANTHROPIC_API_KEY') ?? ''
        }
      }
    )
  } catch (err) {
    setSpawnError(err)
  }

  if (fault.error || !child) {
    status = {
      state: 'error',
      port: null,
      pythonPath,
      edgartoolsVersion: null,
      edgarIdentity,
      error: fault.error ? fault.error.message : 'Failed to spawn the Python sidecar.'
    }
    child = null
    return getSidecarStatus()
  }

  child.stdout?.on('data', (data: Buffer) => {
    stdoutTail = appendTail(stdoutTail, data.toString())
  })
  child.stderr?.on('data', (data: Buffer) => {
    stderrTail = appendTail(stderrTail, data.toString())
  })
  child.on('error', (err) => {
    setSpawnError(err)
  })
  child.on('exit', () => {
    fault.exitedEarly = true
    // If the child dies after a successful start, reflect that we're no longer ready.
    if (status.state === 'ready') {
      status = { ...status, state: 'stopped', port: null }
    }
    child = null
  })

  // Poll /health until ready, the child dies, or we time out. Read the fault box
  // through a function so TS control-flow analysis doesn't keep it narrowed to its
  // post-guard value across the await.
  const currentFault = (): Error | null => fault.error
  const deadline = Date.now() + HEALTH_TIMEOUT_MS
  while (Date.now() < deadline) {
    // A stop (or a newer start) superseded this launch: bail without writing
    // status, so we can't overwrite the user's 'stopped' with a stale 'error'.
    if (myGen !== launchGen) return getSidecarStatus()
    const asyncError = currentFault()
    if (asyncError) {
      if (myGen !== launchGen) return getSidecarStatus()
      status = {
        state: 'error',
        port: null,
        pythonPath,
        edgartoolsVersion: null,
        edgarIdentity,
        error: tailedMessage(asyncError.message)
      }
      stopChild()
      return getSidecarStatus()
    }
    if (fault.exitedEarly) {
      if (myGen !== launchGen) return getSidecarStatus()
      status = {
        state: 'error',
        port: null,
        pythonPath,
        edgartoolsVersion: null,
        edgarIdentity,
        error: tailedMessage(
          'The Python sidecar exited before becoming ready. ' +
            'This can happen if the chosen loopback port was taken by another ' +
            'process between selection and bind (port collision).'
        )
      }
      return getSidecarStatus()
    }

    const health = await probeHealth(port)
    if (myGen !== launchGen) return getSidecarStatus()
    if (health && health.status === 'ok') {
      status = {
        state: 'ready',
        port,
        pythonPath,
        edgartoolsVersion: health.edgartoolsVersion ?? null,
        edgarIdentity: health.edgarIdentity ?? edgarIdentity,
        error: null
      }
      return getSidecarStatus()
    }

    await delay(HEALTH_POLL_INTERVAL_MS)
  }

  // Timed out waiting for /health.
  if (myGen !== launchGen) return getSidecarStatus()
  status = {
    state: 'error',
    port: null,
    pythonPath,
    edgartoolsVersion: null,
    edgarIdentity,
    error: tailedMessage(
      `Timed out after ${Math.round(HEALTH_TIMEOUT_MS / 1000)}s waiting for the Python sidecar to become ready. ` +
        'A loopback port collision is one possible cause.'
    )
  }
  stopChild()
  return getSidecarStatus()
}

/** Append the captured stderr tail (if any) to an error message for diagnosis. */
function tailedMessage(message: string): string {
  const tail = stderrTail.trim() || stdoutTail.trim()
  return tail ? `${message}\n\n${tail}` : message
}

/** Kill the child process if alive (best-effort) and clear the handle. */
function stopChild(): void {
  // Supersede any in-flight doStart() poll loop so it becomes a no-op and can't
  // write a stale status after the child is gone.
  launchGen++
  if (child) {
    try {
      child.kill()
    } catch {
      // best-effort; the handle is cleared regardless
    }
    child = null
  }
}

/** Kill the sidecar if running and mark it stopped. */
export function stopSidecar(): SidecarStatus {
  stopChild()
  status = {
    state: 'stopped',
    port: null,
    pythonPath: status.pythonPath,
    edgartoolsVersion: null,
    edgarIdentity: status.edgarIdentity,
    error: null
  }
  return getSidecarStatus()
}

/**
 * Ensure the sidecar is ready, starting it (or awaiting an in-flight start) as
 * needed. Resolves when ready; throws with the captured error otherwise.
 */
export async function ensureReady(): Promise<SidecarStatus> {
  if (status.state === 'ready' && isChildAlive()) return getSidecarStatus()
  const result = startPromise ? await startPromise : await startSidecar()
  if (result.state !== 'ready') {
    throw new Error(result.error ?? 'The Python sidecar is not ready.')
  }
  return result
}

/**
 * POST a JSON body to a token-guarded sidecar route and return the parsed JSON.
 * Ensures the sidecar is ready first. On a non-2xx response, surfaces the
 * FastAPI `detail` (or the status text) as the thrown Error message.
 */
export async function sidecarPost<T>(
  path: string,
  body: unknown,
  opts?: { timeoutMs?: number }
): Promise<T> {
  const ready = await ensureReady()
  // Snapshot the token on the SAME synchronous tick we read `ready.port`, so the
  // header and the port belong to the same launch. If a restart swaps `token`
  // mid-flight, both would otherwise diverge and produce a 401 against the wrong
  // server.
  const sentToken = token
  // Long-running calls (the agent loop) pass a timeout so a wedged upstream (a
  // hung Anthropic call) can't leave the renderer spinning forever. Other callers
  // omit it and keep the previous unbounded behavior.
  const signal = opts?.timeoutMs ? AbortSignal.timeout(opts.timeoutMs) : undefined
  let res: Response
  try {
    res = await fetch(`http://127.0.0.1:${ready.port}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sidecar-Token': sentToken
      },
      body: JSON.stringify(body ?? {}),
      signal
    })
  } catch (err) {
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      const secs = Math.round((opts?.timeoutMs ?? 0) / 1000)
      throw new Error(`The sidecar request to ${path} timed out after ${secs}s.`)
    }
    throw err
  }
  if (!res.ok) {
    let detail = ''
    try {
      const parsed = (await res.json()) as { detail?: unknown }
      if (parsed && typeof parsed.detail === 'string') detail = parsed.detail
    } catch {
      // body was not JSON; fall back to the status text
    }
    throw new Error(detail || res.statusText || `Sidecar request failed (${res.status})`)
  }
  return (await res.json()) as T
}
