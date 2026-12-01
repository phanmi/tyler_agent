import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

// What a phone needs to add Tyler to its home screen: the manifest, the icons it names, and the
// page's links to them. Vite copies public/ into the build as it is, so the files are read there.

interface ManifestIcon {
  src: string
  sizes: string
  type: string
  purpose?: string
}

interface Manifest {
  name: string
  short_name: string
  start_url: string
  scope: string
  display: string
  orientation: string
  icons: ManifestIcon[]
}

const PNG_SIGNATURE = '89504e470d0a1a0a'

const inFrontend = (relative: string) => path.join(import.meta.dirname, '..', relative)
// The page and the manifest both name a file by its place under the site's root.
const inPublic = (sitePath: string) => inFrontend(`public/${sitePath.replace(/^\//, '')}`)

const manifest = JSON.parse(readFileSync(inPublic('manifest.webmanifest'), 'utf8')) as Manifest
const page = new DOMParser().parseFromString(readFileSync(inFrontend('index.html'), 'utf8'), 'text/html')

// A PNG file states its width and height at fixed places in its first chunk.
function pngSize(file: string): string {
  const bytes = readFileSync(file)
  expect(bytes.subarray(0, 8).toString('hex')).toBe(PNG_SIGNATURE)
  return `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`
}

const linked = (rel: string) => page.querySelector(`link[rel="${rel}"]`)?.getAttribute('href') ?? ''

it('names Tyler and opens it from the site root as an upright app of its own', () => {
  expect(manifest).toMatchObject({
    name: 'Tyler Agent',
    short_name: 'Tyler',
    start_url: '.',
    scope: '.',
    display: 'standalone',
    orientation: 'portrait',
  })
})

it('offers the two icon sizes a phone asks for, and one icon a launcher may cut to its own shape', () => {
  const plainSizes = manifest.icons.filter((icon) => icon.purpose === undefined).map((icon) => icon.sizes)

  expect(plainSizes).toEqual(expect.arrayContaining(['192x192', '512x512']))
  expect(manifest.icons.some((icon) => icon.purpose === 'maskable')).toBe(true)
})

it('names only icons that exist, as PNG files of the size it says', () => {
  expect(manifest.icons.length).toBeGreaterThan(0)
  for (const icon of manifest.icons) {
    expect(icon.type).toBe('image/png')
    expect(pngSize(inPublic(icon.src)), icon.src).toBe(icon.sizes)
  }
})

it('links the manifest and the icons from the page, and each linked file exists', () => {
  expect(linked('manifest')).toBe('/manifest.webmanifest')
  expect(existsSync(inPublic(linked('icon'))), 'the page icon').toBe(true)
  // An iPhone takes this one for the home screen, and expects 180 pixels a side.
  expect(pngSize(inPublic(linked('apple-touch-icon')))).toBe('180x180')
})
