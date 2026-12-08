const assert = require('node:assert/strict')
const http = require('node:http')
const path = require('node:path')
const test = require('node:test')
const { runLauncher } = require('./support/run-launcher.cjs')

const scripts = path.resolve(__dirname, '../../scripts')
const PROXY_SETTING = '--server.forward-headers-strategy=native'
const DEVELOPER_TOKEN = 'ab'.repeat(32)

/** Runs scripts/dev.cjs with these arguments and this environment, up to its backend call. */
function runDevLauncher(argv, env) {
  let stderr = ''
  const stderrRecorder = { write: (text) => (stderr += text) }
  const run = runLauncher('scripts/dev.cjs', scripts, { argv, env, stderr: stderrRecorder })
  return { ...run, stderr: () => stderr }
}

// The launcher only starts a JAR that exists; any file will do, because the start is captured.
test.before(() => {
  process.env.BACKEND_JAR_PATH = __filename
})
test.after(() => {
  delete process.env.BACKEND_JAR_PATH
})

test("npm run phone starts the backend with the developer's token and the behind-a-proxy setting", async () => {
  const environment = { TYLER_ACCESS_TOKEN: DEVELOPER_TOKEN, TYLER_SITE_HOST: 'my-pc.local' }
  const launch = await runDevLauncher(['--phone'], environment).launch
  assert.equal(launch.options.accessToken, DEVELOPER_TOKEN)
  assert.ok(launch.args.includes(PROXY_SETTING))
  assert.ok(launch.args.includes('--server.address=127.0.0.1'), 'only Caddy on this machine reaches the backend')
})

for (const argv of [[], ['--preview']]) {
  test(`npm run ${argv[0] ? 'preview' : 'dev'} starts the backend with a new token and no proxy setting`, async () => {
    // A token in the environment is not the launcher's to use: the page never holds one in these modes.
    const launch = await runDevLauncher(argv, { TYLER_ACCESS_TOKEN: DEVELOPER_TOKEN }).launch
    assert.equal(launch.options.accessToken, undefined)
    assert.ok(!launch.args.includes(PROXY_SETTING))
  })
}

test('npm run phone starts nothing when a setting is missing, and says which', async () => {
  const run = runDevLauncher(['--phone'], { TYLER_ACCESS_TOKEN: DEVELOPER_TOKEN })
  const outcome = await Promise.race([
    run.launch.then(() => 'started the backend'),
    new Promise((resolve) => setTimeout(() => resolve('started nothing'), 200)),
  ])
  assert.equal(outcome, 'started nothing')
  assert.match(run.stderr(), /TYLER_SITE_HOST is not set/)
  assert.equal(run.process.exitCode, 1)
})

// ===== Stopping the launcher =====

const START_FAILURE = 'The front server could not start'

/**
 * Runs scripts/dev.cjs with a started backend and with `front` as its front server, and gives
 * what a test needs to stop it and to see how it ended.
 *
 * The launcher takes its front server for a phone from a module, and that is where this gives it
 * `front`. It treats every front server alike, so what is seen here holds for Vite too.
 */
function runLauncherWithFront(front) {
  const backend = { killed: false, exitCode: null, kill: () => (backend.killed = true) }
  const signals = new Map()
  const ended = Promise.withResolvers()
  let exitCode
  let stderr = ''
  const launcherProcess = {
    argv: ['--phone'],
    env: {},
    on: (signal, handler) => signals.set(signal, handler),
    stderr: { write: (text) => (stderr += text) },
    get exitCode() {
      return exitCode
    },
    // The launcher sets its exit code as the last act of a stop.
    set exitCode(code) {
      exitCode = code
      ended.resolve(code)
    },
  }
  const run = runLauncher('scripts/dev.cjs', scripts, launcherProcess, {
    started: { child: backend, baseUrl: 'http://127.0.0.1:1', port: 1, accessToken: DEVELOPER_TOKEN },
    modules: { 'phone-front.cjs': { phoneFront: () => front } },
  })
  return { launch: run.launch, backend, signals, ended: ended.promise, stderr: () => stderr }
}

/**
 * A front server with a real listener, whose start waits until the test lets it go on. Its close
 * stops only a server that listens, as Vite's does.
 */
function heldFront() {
  const server = http.createServer()
  const startBegan = Promise.withResolvers()
  const startMayGoOn = Promise.withResolvers()
  const startEnded = Promise.withResolvers()
  const front = {
    backendArguments: [],
    accessToken: undefined,
    async start() {
      startBegan.resolve()
      await startMayGoOn.promise
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
      startEnded.resolve()
    },
    async close() {
      if (server.listening) await new Promise((resolve) => server.close(resolve))
    },
  }
  return {
    front,
    server,
    startBegan: startBegan.promise,
    letStartGoOn: startMayGoOn.resolve,
    startEnded: startEnded.promise,
  }
}

for (const [stop, stopIt, exitCode] of [
  ['Ctrl+C', (run) => run.signals.get('SIGINT')(), 0],
  ['the end of the backend', (run, launch) => launch.options.onExit(1, null), 1],
]) {
  test(`${stop} while the front server starts ends the launcher and leaves no server listening`, async (t) => {
    const held = heldFront()
    t.after(() => held.front.close()) // Only when the launcher left the server listening.
    const run = runLauncherWithFront(held.front)
    const launch = await run.launch
    await held.startBegan

    stopIt(run, launch)
    held.letStartGoOn()

    await held.startEnded
    assert.equal(await run.ended, exitCode)
    assert.equal(held.server.listening, false)
    assert.equal(run.backend.killed, true)
  })
}

test('a front server that fails to start is closed, and the launcher says why and ends with 1', async () => {
  let closes = 0
  const front = {
    backendArguments: [],
    accessToken: undefined,
    start: () => Promise.reject(new Error(START_FAILURE)),
    close: async () => void (closes += 1),
  }
  const run = runLauncherWithFront(front)

  assert.equal(await run.ended, 1)
  // The stop sets the exit code, and the launcher writes the reason right after it.
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(closes, 1)
  assert.equal(run.backend.killed, true)
  assert.match(run.stderr(), new RegExp(START_FAILURE))
})
