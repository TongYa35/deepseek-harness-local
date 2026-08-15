/**
 * Renders the web frontend's favicon.svg into apps/desktop/assets/icon.ico
 * (16/32/48/256 PNG entries in one ICO container) for the desktop shortcut
 * and the window/taskbar icon. Runs under plain Node with the playwright
 * browser that apps/web already carries for its e2e suite, so no new
 * dependency and no Electron file:// loading (which sandboxed hosts block).
 *
 * The mark renders in the brand blue (dsh --dsw-static-deepseek-500) instead
 * of the favicon's black, which would be illegible on dark taskbars.
 *
 * Usage: node scripts/build-icon.mjs
 */

import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const FAVICON = join(ROOT, '..', 'web', 'public', 'favicon.svg')
const OUTPUT = join(ROOT, 'assets', 'icon.ico')
const SIZES = [16, 32, 48, 256]
const BRAND_BLUE = '#4176E6'

/** Resolve playwright through apps/web's dependency graph (already installed
 *  for its e2e suite); the desktop shell needs no browser of its own. */
const requireFromWeb = createRequire(join(ROOT, '..', 'web', 'package.json'))
const { chromium } = requireFromWeb('playwright')

/** Strip the dark-scheme override and recolor the mark in brand blue. */
function recolor(svg) {
  const noStyle = svg.replace(/<style>[\s\S]*?<\/style>/, '')
  return noStyle.replace(/fill="#000"/g, `fill="${BRAND_BLUE}"`)
}

/**
 * Wrap PNG payloads in an ICO container. PNG-compressed entries are legal
 * since Windows Vista, so no pixel format conversion is needed.
 * @param pngs - one PNG per entry, in the same order as `sizes`.
 * @param sizes - icon edge lengths; 256 must be encoded as the 0 sentinel.
 */
function buildIco(pngs, sizes) {
  const headerSize = 6
  const entrySize = 16
  const offset = headerSize + entrySize * pngs.length
  const header = Buffer.alloc(offset)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(pngs.length, 4)
  let cursor = offset
  pngs.forEach((png, index) => {
    const entry = headerSize + index * entrySize
    const dim = sizes[index] >= 256 ? 0 : sizes[index]
    header.writeUInt8(dim, entry)
    header.writeUInt8(dim, entry + 1)
    header.writeUInt16LE(1, entry + 4)
    header.writeUInt16LE(32, entry + 6)
    header.writeUInt32LE(png.length, entry + 8)
    header.writeUInt32LE(cursor, entry + 12)
    cursor += png.length
  })
  return Buffer.concat([header, ...pngs])
}

const svg = recolor(readFileSync(FAVICON, 'utf8'))
const dataUri = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')

const browser = await chromium.launch()
try {
  const pngs = []
  for (const size of SIZES) {
    const page = await browser.newPage({ viewport: { width: size, height: size } })
    await page.setContent('<!doctype html><html><body style="margin:0;background:transparent">'
      + `<img src="${dataUri}" width="${size}" height="${size}"></body></html>`)
    pngs.push(await page.screenshot({ omitBackground: true }))
    await page.close()
  }
  const ico = buildIco(pngs, SIZES)
  mkdirSync(dirname(OUTPUT), { recursive: true })
  writeFileSync(OUTPUT, ico)
  console.log(`icon.ico written: ${ico.length} bytes, ${SIZES.length} PNG entries (${SIZES.join('/')}px)`)
} finally {
  await browser.close()
}
