const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const { phoneFront, phoneSettings, caddyEnvironment, addressesOfThisMachine } = require('../../scripts/phone-front.cjs')

const TOKEN = 'ab'.repeat(32)
const MACHINE = 'my-pc, 192.168.1.20'

test('the token and the address are read from the environment, without surrounding spaces', () => {
  const settings = phoneSettings({ TYLER_ACCESS_TOKEN: ` ${TOKEN}\n`, TYLER_SITE_HOST: ' my-pc.local ' }, MACHINE)
  assert.deepEqual(settings, { accessToken: TOKEN, siteHost: 'my-pc.local' })
})

test('a missing token stops the start, because a new one per start would sign every phone out', () => {
  assert.throws(() => phoneSettings({ TYLER_SITE_HOST: 'my-pc.local' }, MACHINE), /TYLER_ACCESS_TOKEN is not set/)
  assert.throws(() => phoneSettings({ TYLER_ACCESS_TOKEN: '  ', TYLER_SITE_HOST: 'my-pc.local' }, MACHINE), /not set/)
})

for (const malformed of [TOKEN.slice(1), TOKEN.toUpperCase(), `${TOKEN}0`, 'g'.repeat(64)]) {
  test(`a token of ${malformed.length} characters like ${malformed.slice(0, 4)}… is refused without being shown`, () => {
    assert.throws(
      () => phoneSettings({ TYLER_ACCESS_TOKEN: malformed, TYLER_SITE_HOST: 'my-pc.local' }, MACHINE),
      (error) =>
        error.message.includes('TYLER_ACCESS_TOKEN must be 64 characters') &&
        error.message.includes(`It has ${malformed.length} characters.`) &&
        !error.message.includes(malformed),
    )
  })
}

test('a missing address stops the start and lists what this machine is called', () => {
  assert.throws(
    () => phoneSettings({ TYLER_ACCESS_TOKEN: TOKEN }, MACHINE),
    /TYLER_SITE_HOST is not set.*This machine has: my-pc, 192\.168\.1\.20\./,
  )
})

for (const siteHost of ['my-pc', 'my-pc.local', '192.168.1.20', 'my-pc.local:8443']) {
  test(`the address ${siteHost} is accepted`, () => {
    const settings = phoneSettings({ TYLER_ACCESS_TOKEN: TOKEN, TYLER_SITE_HOST: siteHost }, MACHINE)
    assert.equal(settings.siteHost, siteHost)
  })
}

// Caddy would serve http://my-pc over plain HTTP, and would take the rest as other configuration.
for (const siteHost of ['http://my-pc', 'https://my-pc', 'my-pc/', 'my pc', 'my-pc {', '-my-pc', 'my-pc:port']) {
  test(`the address "${siteHost}" is refused, and the error shows it`, () => {
    assert.throws(
      () => phoneSettings({ TYLER_ACCESS_TOKEN: TOKEN, TYLER_SITE_HOST: siteHost }, MACHINE),
      (error) => error.message.includes('TYLER_SITE_HOST must be') && error.message.endsWith(siteHost),
    )
  })
}

test('an error about the address never shows the token', () => {
  const environment = { TYLER_ACCESS_TOKEN: TOKEN, TYLER_SITE_HOST: 'https://my-pc' }
  assert.throws(
    () => phoneSettings(environment, MACHINE),
    (error) => !error.message.includes(TOKEN),
  )
})

test("this machine's name and its network addresses are listed, without loopback and IPv6", () => {
  const interfaces = {
    'Wi-Fi': [
      { family: 'IPv6', address: 'fe80::1', internal: false },
      { family: 'IPv4', address: '192.168.1.20', internal: false },
    ],
    Ethernet: [{ family: 'IPv4', address: '10.0.0.7', internal: false }],
    Loopback: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
  }
  assert.equal(addressesOfThisMachine('my-pc', interfaces), 'my-pc, 192.168.1.20, 10.0.0.7')
})

// Windows finds a variable whatever the case of its name, so there the launcher reads either one.
for (const tokenVariable of ['TYLER_ACCESS_TOKEN', 'tyler_access_token']) {
  test(`Caddy gets the three settings of its configuration and never the token from ${tokenVariable}`, () => {
    const environment = { [tokenVariable]: TOKEN, TYLER_SITE_HOST: 'ignored', PATH: 'kept' }
    const forCaddy = caddyEnvironment(environment, 'my-pc.local', 43210)
    assert.equal(forCaddy.TYLER_SITE_HOST, 'my-pc.local')
    assert.equal(forCaddy.TYLER_BACKEND_ADDRESS, '127.0.0.1:43210')
    assert.equal(forCaddy.TYLER_FRONTEND_DIR, path.resolve(__dirname, '../../dist').replaceAll('\\', '/'))
    assert.equal(forCaddy.PATH, 'kept')
    assert.ok(!Object.values(forCaddy).includes(TOKEN))
    assert.equal(environment[tokenVariable], TOKEN, "the launcher's own environment is unchanged")
  })
}

test('the front server asks the backend for the token and the behind-a-proxy setting', () => {
  const front = phoneFront({ TYLER_ACCESS_TOKEN: TOKEN, TYLER_SITE_HOST: 'my-pc.local' })
  assert.equal(front.accessToken, TOKEN)
  assert.deepEqual(front.backendArguments, ['--server.forward-headers-strategy=native'])
  front.close() // Nothing was started, so there is nothing to stop.
})

test('a machine without Caddy is told so, and the launcher is told to stop', async (t) => {
  const emptyDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'tyler-no-caddy-'))
  t.after(() => fs.rmSync(emptyDirectory, { recursive: true, force: true })) // Only this test's mkdtemp directory.
  let stderr = ''
  t.mock.method(process.stderr, 'write', (text) => {
    stderr += text
    return true
  })
  const front = phoneFront({ TYLER_ACCESS_TOKEN: TOKEN, TYLER_SITE_HOST: 'my-pc.local', PATH: emptyDirectory })
  const stopped = Promise.withResolvers()
  front.start({ port: 43210 }, stopped.resolve)
  await stopped.promise
  assert.match(stderr, /Could not start Caddy: Caddy was not found\. Install it and put it on PATH\./)
  assert.ok(!stderr.includes(TOKEN))
  front.close()
})
