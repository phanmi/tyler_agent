const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createRequire } = require('node:module')
const backend = require('../../../electron/backend-process.cjs')

const frontend = path.resolve(__dirname, '../../..')

/**
 * Execute a real launcher without opening a window. `launcherProcess` replaces parts of the
 * `process` the launcher sees, such as `argv`. Its getters and setters are kept, so a test can
 * learn the moment at which the launcher sets `exitCode`.
 *
 * The launcher stops at its backend call, and so starts no front server, unless `standIns` has:
 *   started   what the backend call resolves to, in place of a call that never ends
 *   modules   what the launcher gets in place of modules of its own, by the end of the required name
 *
 * The result has `launch`, which resolves to what the launcher passed to `startBackendProcess`,
 * and `process`, the object the launcher saw.
 */
function runLauncher(entry, directory, launcherProcess = {}, standIns = {}) {
  const source = path.join(frontend, entry)
  const requireSource = createRequire(source)
  const captured = Promise.withResolvers()
  const quiet = { write() {} }
  const app = { isPackaged: false, on() {}, quit() {}, whenReady: () => Promise.resolve() }
  const seenProcess = Object.defineProperties(
    { argv: [], platform: process.platform, on() {}, stdout: quiet, stderr: quiet },
    Object.getOwnPropertyDescriptors(launcherProcess),
  )
  const replacedModules = Object.entries(standIns.modules ?? {})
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
              // Stop at this boundary unless the test gave a started backend. A test that needs
              // a child starts one from the captured values.
              return standIns.started ?? new Promise(() => {})
            },
          }
        }
        const replaced = replacedModules.find(([ending]) => name.endsWith(ending))
        if (replaced) return replaced[1]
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
