'use strict'

/**
 * gen-esp-glyph.js — builds resource_pack/font/glyph_F8.png
 *
 * One colored square per storage type (U+F800+): solid fill with a
 * semi-transparent black outline ring and transparent outer margin per cell.
 */

const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

const CELL = 32
const W = CELL * 16
const H = CELL * 16
const OUT = path.join(__dirname, '..', 'resource_pack', 'font', 'glyph_F8.png')
const BORDER = 2
const OUTLINE = 4
const OUTLINE_RGB = [0, 0, 0]
const OUTLINE_ALPHA_INNER = 175
const OUTLINE_ALPHA_OUTER = 95

const COLORS = [
  /* F800 */ { name: 'chest',     rgb: [225, 145,  40] },
  /* F801 */ { name: 'barrel',    rgb: [165, 110,  55] },
  /* F802 */ { name: 'shulker',   rgb: [200, 130, 200] },
  /* F803 */ { name: 'hopper',    rgb: [ 80,  80,  80] },
  /* F804 */ { name: 'dropper',   rgb: [120, 120, 120] },
  /* F805 */ { name: 'dispenser', rgb: [120, 120, 120] },
  /* F806 */ { name: 'furnace',   rgb: [100, 100, 100] },
  /* F807 */ { name: 'brewing',   rgb: [180,  60, 180] },
  /* F808 */ { name: 'beacon',    rgb: [ 80, 230, 230] },
  /* F809 */ { name: 'etable',    rgb: [140,  60, 200] },
  /* F80A */ { name: 'bookshelf', rgb: [220, 180,  90] },
  /* F80B */ { name: 'spawner',   rgb: [230,  60,  60] },
  /* F80C */ { name: 'portal',    rgb: [180,  80, 230] },
  /* F80D */ { name: 'coal',      rgb: [ 60,  60,  60] },
  /* F80E */ { name: 'iron',      rgb: [220, 200, 170] },
  /* F80F */ { name: 'gold',      rgb: [255, 220,  60] },
  /* F810 */ { name: 'diamond',   rgb: [ 90, 230, 230] },
  /* F811 */ { name: 'emerald',   rgb: [ 60, 220, 100] },
  /* F812 */ { name: 'lapis',     rgb: [ 60, 110, 220] },
  /* F813 */ { name: 'redstone',  rgb: [220,  60,  60] },
  /* F814 */ { name: 'copper',    rgb: [220, 130,  80] },
  /* F815 */ { name: 'debris',    rgb: [120,  80,  60] },
  /* F816 */ { name: 'quartz',    rgb: [240, 235, 220] },
  /* F817 */ { name: 'player_rect_top',    rgb: [180, 80, 230], outline: 'top' },
  /* F818 */ { name: 'player_rect_bottom', rgb: [180, 80, 230], outline: 'bottom' },
  /* F819 */ { name: 'player_rect_mid',    rgb: [180, 80, 230], outline: 'middle' },
  /* F81A */ { name: 'netherwart', rgb: [140, 20, 20] }
]

const pixels = Buffer.alloc(W * H * 4, 0)

function setPx (x, y, rgb, a = 255) {
  if (x < 0 || y < 0 || x >= W || y >= H) return
  const p = (y * W + x) * 4
  pixels[p] = rgb[0]
  pixels[p + 1] = rgb[1]
  pixels[p + 2] = rgb[2]
  pixels[p + 3] = a
}

function fillCell (idx, r, g, b) {
  const col = idx % 16
  const row = Math.floor(idx / 16)
  const x0 = col * CELL
  const y0 = row * CELL
  const outer = BORDER
  const outerEnd = CELL - 1 - BORDER
  const inner = outer + OUTLINE
  const innerEnd = outerEnd - OUTLINE
  for (let y = outer; y < outerEnd; y++) {
    for (let x = outer; x < outerEnd; x++) {
      const solid = x >= inner && x < innerEnd && y >= inner && y < innerEnd
      if (solid) {
        setPx(x0 + x, y0 + y, [r, g, b], 255)
        continue
      }
      let depth = OUTLINE
      if (x < inner) depth = Math.min(depth, inner - x)
      if (x >= innerEnd) depth = Math.min(depth, x - innerEnd + 1)
      if (y < inner) depth = Math.min(depth, inner - y)
      if (y >= innerEnd) depth = Math.min(depth, y - innerEnd + 1)
      const t = (depth - 1) / Math.max(1, OUTLINE - 1)
      const alpha = Math.round(OUTLINE_ALPHA_INNER + (OUTLINE_ALPHA_OUTER - OUTLINE_ALPHA_INNER) * t)
      setPx(x0 + x, y0 + y, OUTLINE_RGB, alpha)
    }
  }
}

function fillCellOutline (idx, side, r, g, b) {
  const col = idx % 16
  const row = Math.floor(idx / 16)
  const x0 = col * CELL
  const y0 = row * CELL
  const T = 3
  const lim = CELL - 1 - BORDER
  const start = BORDER
  for (let y = start; y < lim; y++) {
    for (let x = start; x < lim; x++) {
      const onLeft = x < start + T
      const onRight = x >= lim - T
      const onTop = y < start + T
      const onBottom = y >= lim - T
      let draw = onLeft || onRight
      if (side === 'top' && onTop) draw = true
      if (side === 'bottom' && onBottom) draw = true
      if (!draw) continue
      setPx(x0 + x, y0 + y, [r, g, b])
    }
  }
}

for (let i = 0; i < COLORS.length; i++) {
  const c = COLORS[i]
  if (c.outline) fillCellOutline(i, c.outline, c.rgb[0], c.rgb[1], c.rgb[2])
  else fillCell(i, c.rgb[0], c.rgb[1], c.rgb[2])
}

const scanlines = Buffer.alloc(H * (1 + W * 4))
for (let y = 0; y < H; y++) {
  const dst = y * (1 + W * 4)
  scanlines[dst] = 0
  pixels.copy(scanlines, dst + 1, y * W * 4, (y + 1) * W * 4)
}
const compressed = zlib.deflateSync(scanlines)
const SIG = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(W, 0)
ihdr.writeUInt32BE(H, 4)
ihdr[8] = 8
ihdr[9] = 6
ihdr[10] = 0
ihdr[11] = 0
ihdr[12] = 0

function crc32 (buf) {
  let crc = 0xFFFFFFFF
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i]
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1))
  }
  return (crc ^ 0xFFFFFFFF) >>> 0
}

function chunk (type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const tb = Buffer.from(type, 'ascii')
  const cb = Buffer.alloc(4)
  cb.writeUInt32BE(crc32(Buffer.concat([tb, data])), 0)
  return Buffer.concat([len, tb, data, cb])
}

const png = Buffer.concat([SIG, chunk('IHDR', ihdr), chunk('IDAT', compressed), chunk('IEND', Buffer.alloc(0))])
fs.writeFileSync(OUT, png)
console.log(`Wrote ${OUT} (${png.length} bytes, ${W}x${H}, ${COLORS.length} glyphs)`)