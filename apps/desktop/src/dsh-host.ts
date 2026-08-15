/**
 * Spawns the `dsh web` host as a plain Node child process and watches its
 * stdout for the printed `dsh web:` URL line. The host is a full product
 * backend (Cordis plugin tree, native modules, SQLite), so it deliberately
 * runs in a sibling Node process, never inside Electron's runtime: Electron's
 * ABI breaks prebuilt native addons and the web profile owns its own
 * lifecycle. The shell only leases a loopback port through `--port 0` and
 * reuses the printed URL as its ready signal.
 */

import { spawn, type ChildProcessByStdio } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { Readable } from 'node:stream'

/** Cap on waiting for the printed URL line before the launch is a failure. */
const URL_READY_TIMEOUT_MS = 60_000

/** Matches the `dsh web: http://127.0.0.1:PORT` line printed by dsh-web-app. */
const URL_LINE = /dsh web:\s+(https?:\/\/[^\s]+)/

/** Failure reason for a dsh child that never prints its URL line. */
class DshHostTimeoutError extends Error {
  constructor() {
    super(`dsh web printed no URL line within ${URL_READY_TIMEOUT_MS / 1000}s`)
  }
}

/** Failure reason for a dsh child that exits before printing its URL line. */
class DshHostExitError extends Error {
  constructor(code: number | null) {
    super(`dsh web exited before ready with code ${String(code)}`)
  }
}

/**
 * Resolve the built `dsh` CLI entry (apps/cli/lib/bin.js) through the
 * workspace-installed package. `@deepseek-ai/dsh/package.json` resolves
 * because the desktop shell declares the CLI as a dependency.
 * @returns absolute path to the built bin entry.
 */
function resolveDshBin(): string {
  const require = createRequire(import.meta.url)
  const packageJson = require.resolve('@deepseek-ai/dsh/package.json')
  return join(dirname(packageJson), 'lib', 'bin.js')
}

/** A running dsh web child: its printed URL and its stop control. */
export interface DshHost {
  /** The loopback URL the host announced (what the window loads). */
  url: string
  /** Invoked once when the child exits on its own (crash, kill -9, ...). */
  onExit(callback: (code: number | null) => void): void
  /** Terminates the child and its process tree; resolves when it is gone. */
  stop(): Promise<void>
}

/**
 * Spawn the built dsh CLI in web mode on an OS-assigned loopback port and
 * resolve once its URL line appears. stdout/stderr are forwarded with a
 * `[dsh]` prefix so host diagnostics stay visible next to Electron's.
 * @param nodeExecutable - Node binary to run the CLI with (defaults to the
 *   `node` on PATH; overridable via `DSH_NODE` for pinned toolchains).
 * @returns the running host.
 */
export function startDshHost(nodeExecutable: string = process.env.DSH_NODE ?? 'node'): Promise<DshHost> {
  const bin = resolveDshBin()
  const child: ChildProcessByStdio<null, Readable, Readable> = spawn(nodeExecutable, [bin, 'web', '--port', '0'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    detached: process.platform !== 'win32',
  })

  return new Promise<DshHost>((resolve, reject) => {
    let settled = false
    let pending = ''
    /** Set by stop(): an intentional shutdown must not fire onExit reports. */
    let stopping = false
    const onExit: Array<(code: number | null) => void> = []

    const timeout = setTimeout(() => {
      settled = true
      child.kill()
      reject(new DshHostTimeoutError())
    }, URL_READY_TIMEOUT_MS)

    const forward = (chunk: Buffer, isError: boolean): void => {
      const text = chunk.toString()
      if (isError) process.stderr.write(`[dsh] ${text}`)
      else {
        process.stdout.write(`[dsh] ${text}`)
        if (!settled) pending += text
        // Drain every complete line in the chunk: the URL line can follow
        // earlier output in one chunk, and after it the stream may go quiet,
        // so a single-line check per chunk could wait on data that never comes.
        while (!settled && pending.includes('\n')) {
          const lineEnd = pending.indexOf('\n')
          const line = pending.slice(0, lineEnd)
          pending = pending.slice(lineEnd + 1)
          const match = URL_LINE.exec(line)
          if (match && match[1]) {
            settled = true
            clearTimeout(timeout)
            resolve({
              url: match[1],
              onExit: callback => onExit.push(callback),
              stop: () => {
                stopping = true
                return stopChild(child)
              },
            })
          }
        }
      }
    }

    child.stdout.on('data', (chunk: Buffer) => { forward(chunk, false) })
    child.stderr.on('data', (chunk: Buffer) => { forward(chunk, true) })
    child.on('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      reject(error)
    })
    child.on('exit', (code) => {
      if (!stopping) for (const callback of onExit) callback(code)
      if (settled) return
      settled = true
      clearTimeout(timeout)
      reject(new DshHostExitError(code))
    })
  })
}

/**
 * Terminate the dsh child and its whole process tree. On Windows the CLI is
 * spawned without a job object, so `taskkill /T` is the reliable way to reach
 * grandchildren (bash/pwsh shells the host may have opened); elsewhere the
 * detached process group receives SIGTERM.
 * @param child - the dsh child to terminate.
 */
function stopChild(child: ChildProcessByStdio<null, Readable, Readable>): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve()
      return
    }
    if (process.platform === 'win32' && child.pid) {
      const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true })
      // spawn failure fires 'error' without 'exit'; either way the tree is
      // beyond our reach and quit must proceed.
      killer.on('error', () => { resolve() })
      killer.on('exit', () => { resolve() })
      return
    }
    const pid = child.pid
    if (pid === undefined) {
      resolve()
      return
    }
    child.once('exit', () => { resolve() })
    try {
      process.kill(-pid, 'SIGTERM')
    } catch {
      child.kill('SIGTERM')
    }
  })
}
