const assert = require('node:assert/strict')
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
