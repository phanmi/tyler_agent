// Serves the built page to a phone: Caddy, over HTTPS, in front of the backend that the
// development launcher starts. The Caddy configuration is caddy/Caddyfile.development.
const { spawn } = require('node:child_process')
const os = require('node:os')
const path = require('node:path')

const CADDYFILE = path.join(__dirname, '..', '..', 'caddy', 'Caddyfile.development')
const BUILT_FRONTEND = path.join(__dirname, '..', 'dist')

const ACCESS_TOKEN_VARIABLE = 'TYLER_ACCESS_TOKEN'
const SITE_HOST_VARIABLE = 'TYLER_SITE_HOST'
const FRONTEND_DIR_VARIABLE = 'TYLER_FRONTEND_DIR'
const BACKEND_ADDRESS_VARIABLE = 'TYLER_BACKEND_ADDRESS'

// The backend refuses any other token too, but says so at the end of a long start-up failure.
const ACCESS_TOKEN_PATTERN = /^[0-9a-f]{64}$/

// A name or an IP address, with a port if Caddy is not to use 443. A scheme is refused, so the
// page can never be served over plain HTTP, where a browser would not keep the sign-in cookie.
const SITE_HOST_PATTERN = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i

// Behind Caddy the backend sees plain HTTP. With this setting it takes the page's scheme, host
// and port from the forwarded headers Caddy sends, and so knows the page's writes as its own.
const BACKEND_ARGUMENTS = ['--server.forward-headers-strategy=native']

/** The names a phone on the same network could use for this machine, for the error message. */
function addressesOfThisMachine(hostName, networkInterfaces) {
  const addresses = Object.values(networkInterfaces)
    .flat()
    .filter((address) => address.family === 'IPv4' && !address.internal)
    .map((address) => address.address)
  return [hostName, ...addresses].join(', ')
}

/** The token the developer made once. An error never shows it. */
function accessTokenFrom(environment) {
  const accessToken = environment[ACCESS_TOKEN_VARIABLE]?.trim()
  if (!accessToken) {
    throw new Error(
      `${ACCESS_TOKEN_VARIABLE} is not set. A phone stays signed in with this token, so it must be the same ` +
        'on every start: 64 characters of 0 to 9 and a to f, made once and kept like a password.',
    )
  }
  if (!ACCESS_TOKEN_PATTERN.test(accessToken)) {
    throw new Error(
      `${ACCESS_TOKEN_VARIABLE} must be 64 characters of 0 to 9 and a to f, with no capital letters. ` +
        `It has ${accessToken.length} characters.`,
    )
  }
  return accessToken
}

/** The address the phone uses for this machine. */
function siteHostFrom(environment, machineAddresses) {
  const siteHost = environment[SITE_HOST_VARIABLE]?.trim()
  if (!siteHost) {
    throw new Error(
      `${SITE_HOST_VARIABLE} is not set. Set it to the name or the IP address that the phone uses ` +
        `to reach this machine. This machine has: ${machineAddresses}.`,
    )
  }
  if (!SITE_HOST_PATTERN.test(siteHost)) {
    throw new Error(
      `${SITE_HOST_VARIABLE} must be a name or an IP address, with a port if it is not 443, ` +
        `and without https:// or a path. It is: ${siteHost}`,
    )
  }
  return siteHost
}

/** Reads what the developer has to supply, and says what is missing or wrong. */
function phoneSettings(environment, machineAddresses) {
  return { accessToken: accessTokenFrom(environment), siteHost: siteHostFrom(environment, machineAddresses) }
}

/**
 * Caddy gets the three settings of its configuration, and not the token, which it never needs.
 * Windows finds a variable whatever the case of its name, so the launcher can have read the token
 * from a name in small letters. The token is left out under every spelling of the name.
 */
function caddyEnvironment(environment, siteHost, backendPort) {
  const forCaddy = Object.fromEntries(
    Object.entries(environment).filter(([name]) => name.toUpperCase() !== ACCESS_TOKEN_VARIABLE),
  )
  forCaddy[SITE_HOST_VARIABLE] = siteHost
  // Caddy takes forward slashes on Windows too, and its configuration format gives a backslash a meaning.
  forCaddy[FRONTEND_DIR_VARIABLE] = BUILT_FRONTEND.replaceAll('\\', '/')
  forCaddy[BACKEND_ADDRESS_VARIABLE] = `127.0.0.1:${backendPort}`
  return forCaddy
}

/**
 * The development launcher's front server for a phone. It fails before anything is started when
 * a setting is missing or malformed. Caddy writes to this terminal itself, so its log is readable
 * there.
 */
function phoneFront(environment) {
  const settings = phoneSettings(environment, addressesOfThisMachine(os.hostname(), os.networkInterfaces()))
  let caddy = null
  return {
    backendArguments: BACKEND_ARGUMENTS,
    accessToken: settings.accessToken,
    start(started, onExit) {
      caddy = spawn('caddy', ['run', '--config', CADDYFILE, '--adapter', 'caddyfile'], {
        env: caddyEnvironment(environment, settings.siteHost, started.port),
        stdio: ['ignore', 'inherit', 'inherit'],
        windowsHide: true,
      })
      caddy.on('error', (error) => {
        const reason = error.code === 'ENOENT' ? 'Caddy was not found. Install it and put it on PATH.' : error.message
        process.stderr.write(`Could not start Caddy: ${reason}\n`)
        onExit()
      })
      caddy.on('exit', (code, signal) => {
        process.stderr.write(`Caddy exited: code=${code} signal=${signal}\n`)
        onExit()
      })
      // The process exists now. Caddy has not read its configuration or taken its ports yet.
      caddy.on('spawn', () => process.stdout.write(`Starting Caddy for https://${settings.siteHost}\n`))
    },
    close() {
      caddy?.kill()
    },
  }
}

module.exports = { phoneFront, phoneSettings, caddyEnvironment, addressesOfThisMachine }
