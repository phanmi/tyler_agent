const fs = require('node:fs')
const path = require('node:path')
const { resolveJavaPath, resolveJarPath, startBackendProcess } = require('../electron/backend-process.cjs')
const { phoneFront } = require('./phone-front.cjs')

// This launcher starts a backend, and then a front server that serves the page and passes /api
// to that backend. A front server has:
//   backendArguments        what the backend needs besides its address, for this front server
//   accessToken             the token the backend must use; undefined gets a new one per start
//   start(started, onExit)  starts it for the started backend, and calls onExit if it stops on its own
//   close()                 stops it, and does nothing when it never started. The launcher calls it
//                           only when no start is under way.

/** Vite: the development server, or with previewMode its server for the built page. */
function viteFront(previewMode) {
  let vite = null
  return {
    backendArguments: [],
    accessToken: undefined,
    async start(started) {
      process.env.TYLER_BACKEND_URL = started.baseUrl
      process.env.TYLER_ACCESS_TOKEN = started.accessToken
      const { createServer, preview } = await import('vite')
      const config = { configFile: path.join(__dirname, '..', 'vite.config.ts') }
      if (previewMode) {
        vite = await preview(config)
      } else {
        vite = await createServer(config)
        await vite.listen()
      }
      vite.printUrls()
    },
    async close() {
      if (vite) await vite.close()
    },
  }
}

async function main() {
  const front = process.argv.includes('--phone')
    ? phoneFront(process.env)
    : viteFront(process.argv.includes('--preview'))
  const jarPath = resolveJarPath()
  if (!fs.existsSync(jarPath)) {
    throw new Error(`Backend JAR not found: ${jarPath}\nRun mvn package in the project root first`)
  }

  let started = null
  let stopping = false
  // The front server's start, from the moment it begins. It stays here after it has ended.
  let frontStart = null
  const startup = new AbortController()
  async function stop(exitCode = 0) {
    if (stopping) return
    stopping = true
    startup.abort()
    started?.child.kill()
    // A front server that is still starting is not closed. Before it exists there is nothing to
    // close, and Vite's close does not stop a server that has yet to listen. Either way it would
    // start afterwards and keep listening, with no backend behind it. So the stop waits until
    // the start has ended, whichever way, and then closes what has started.
    await frontStart?.catch(() => {})
    await front.close()
    process.exitCode = exitCode
  }

  process.on('SIGINT', () => {
    void stop()
  })
  process.on('SIGTERM', () => {
    void stop()
  })
  try {
    started = await startBackendProcess(
      resolveJavaPath(),
      ['-jar', jarPath, '--server.address=127.0.0.1', '--server.port=0', ...front.backendArguments],
      {
        accessToken: front.accessToken,
        // The development worker command is relative to the repository root.
        cwd: path.join(__dirname, '..', '..'),
        signal: startup.signal,
        onSpawn: (child) => {
          started = { child }
        },
        onStdout: (data) => process.stdout.write(`[backend] ${data}`),
        onStderr: (data) => process.stderr.write(`[backend] ${data}`),
        onExit: (code, signal) => {
          process.stderr.write(`Backend exited: code=${code} signal=${signal}\n`)
          void stop(1)
        },
      },
    )
    if (stopping) {
      started.child.kill()
      return
    }
    if (started.child.exitCode !== null) throw new Error('Backend exited immediately after startup')

    process.stdout.write(`Backend ready at ${started.baseUrl}\n`)
    // Vite's start is async and Caddy's is not. The async function gives both the same form.
    frontStart = (async () => front.start(started, () => void stop(1)))()
    await frontStart
  } catch (error) {
    await stop(1)
    throw error
  }
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
})
