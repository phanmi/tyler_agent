const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createRequire } = require('node:module')
const backend = require('../../../electron/backend-process.cjs')

const frontend = path.resolve(__dirname, '../../..')

/**
 * Execute a real launcher up to its backend call without opening a window or starting a front
 * server. `launcherProcess` replaces parts of the `process` the launcher sees, such as `argv`.
 * The result has `launch`, which resolves to what the launcher passed to `startBackendProcess`,
 * and `process`, the object the launcher saw.
 */
function runLauncher(entry, directory, launcherProcess = {}) {
  const source = path.join(frontend, entry)
  const requireSource = createRequire(source)
  const captured = Promise.withResolvers()
  const quiet = { write() {} }
  const app = { isPackaged: false, on() {}, quit() {}, whenReady: () => Promise.resolve() }
  const seenProcess = {
    argv: [],
    platform: process.platform,
    on() {},
    stdout: quiet,
    stderr: quiet,
    ...launcherProcess,
  }
  vm.runInNewContext(
    fs.readFileSync(source, 'utf8'),
    {
      __dirname: directory,
      AbortController,
      console: { log() {}, error() {} },
      process: seenProcess,
      require(name) {
        if (name.endsWith('backend-process.cjs')) {
          return {
            ...backend,
            startBackendProcess(command, args, options) {
              captured.resolve({ command, args, options })
              // Stop at this boundary; a test that needs a child starts one from the captured values.
              return new Promise(() => {})
            },
          }
        }
        if (name === 'electron') return { app, ipcMain: { on() {}, handle() {} } }
        if (name.endsWith('installer-events.cjs')) return { handleInstallerEvent: () => false }
        return requireSource(name)
      },
    },
    { filename: source, timeout: 1000 },
  )
  return { launch: captured.promise, process: seenProcess }
}

module.exports = { runLauncher }
