'use strict'

/**
 * gen-esp-glyph.js — builds resource_pack/font/glyph_F8.png
 *
 * One PNG holds multiple solid colored squares, one per block type. Each
 * cell maps to a single Unicode code-point in the U+F8xx PUA range
 * (cell n = U+F800 + n). ESP modules use the codepoint of their type
 * directly as the nametag — colors are baked into the texture, no §-color
 * codes needed (which were unreliable across multilines and pages).
 *
 * Run after editing colors:
 *   node scripts/gen-esp-glyph.js
 *
 * Output PNG is committed to git so the pack always ships with it.
 */

const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

// CELL = pixel size of each glyph cell.
//   16 → 1× (same as vanilla text)
//   32 → 2× chunkier
//   48 → 3× big
//   96 → 6× SCREEN-FILLING (don't)
// Sweet spot for "block-face sized" tag is around 24-32.
const CELL = 32
const W = CELL * 16, H = CELL * 16
const OUT = path.join(__dirname, '..', 'resource_pack', 'font', 'glyph_F8.png')

// One color per type. Index = U+F800 + entry index (so #0 = U+F800,
// #1 = U+F801, ..., #21 = U+F815). Add new types here, regen, and
// reference the unicode in the ESP modules.
//
// Optional `outline` field: 'top' / 'bottom' renders a hollow border
// (2x-tall ESP rectangle when stacked: top glyph + bottom glyph).
const COLORS = [
  // ─ Storage (matches storageesp.js types) ─
  /* F800 */ { name: 'chest',     rgb: [225, 145,  40] },  // orange-gold
  /* F801 */ { name: 'barrel',    rgb: [165, 110,  55] },  // brown
  /* F802 */ { name: 'shulker',   rgb: [200, 130, 200] },  // light purple
  /* F803 */ { name: 'hopper',    rgb:  [80,  80,  80] },  // dark gray
  /* F804 */ { name: 'dropper',   rgb: [120, 120, 120] },  // gray
  /* F805 */ { name: 'dispenser', rgb: [120, 120, 120] },  // gray
  /* F806 */ { name: 'furnace',   rgb: [100, 100, 100] },  // stone
  /* F807 */ { name: 'brewing',   rgb: [180,  60, 180] },  // magenta
  /* F808 */ { name: 'beacon',    rgb:  [80, 230, 230] },  // cyan
  /* F809 */ { name: 'etable',    rgb: [140,  60, 200] },  // dark purple
  /* F80A */ { name: 'bookshelf', rgb: [220, 180,  90] },  // gold-tan
  // ─ Spawner ─
  /* F80B */ { name: 'spawner',   rgb: [230,  60,  60] },  // red
  // ─ Portal ─
  /* F80C */ { name: 'portal',    rgb: [180,  80, 230] },  // purple
  // ─ Ores (matches oreesp.js types) ─
  /* F80D */ { name: 'coal',      rgb:  [60,  60,  60] },
  /* F80E */ { name: 'iron',      rgb: [220, 200, 170] },
  /* F80F */ { name: 'gold',      rgb: [255, 220,  60] },
  /* F810 */ { name: 'diamond',   rgb:  [90, 230, 230] },
  /* F811 */ { name: 'emerald',   rgb:  [60, 220, 100] },
  /* F812 */ { name: 'lapis',     rgb:  [60, 110, 220] },
  /* F813 */ { name: 'redstone',  rgb: [220,  60,  60] },
  /* F814 */ { name: 'copper',    rgb: [220, 130,  80] },
  /* F815 */ { name: 'debris',    rgb: [120,  80,  60] },
  /* F816 */ { name: 'quartz',    rgb: [240, 235, 220] },
  // ─ Player rectangle outline (3 stacked: top + middle + bottom = ~50% taller than 2-stack) ─
  /* F817 */ { name: 'player_rect_top',    rgb: [180,  80, 230], outline: 'top'    },
  /* F818 */ { name: 'player_rect_bottom', rgb: [180,  80, 230], outline: 'bottom' },
  /* F819 */ { name: 'player_rect_mid',    rgb: [180,  80, 230], outline: 'middle' }
]

const pixels = Buffer.alloc(W * H * 4)

function fillCell (idx, r, g, b) {
  const col = idx % 16
  const row = Math.floor(idx / 16)
  const x0 = col * CELL
  const y0 = row * CELL
  // Leave 1px transparent border on the right + bottom so adjacent chars
  // don't visually merge.
  for (let y = 0; y < CELL - 1; y++) {
    for (let x = 0; x < CELL - 1; x++) {
      const p = ((y0 + y) * W + (x0 + x)) * 4
      pixels[p]     = r
      pixels[p + 1] = g
      pixels[p + 2] = b
      pixels[p + 3] = 255
    }
  }
}

// Half-rectangle outline glyph. side='top' draws top + L + R borders (no
// bottom). side='bottom' draws bottom + L + R borders (no top). Stacking
// the two with a multiline nametag (\uF817\n\uF818) gives a hollow tall
// rectangle 2× as tall as a regular cell.
function fillCellOutline (idx, side, r, g, b) {
  const col = idx % 16
  const row = Math.floor(idx / 16)
  const x0 = col * CELL
  const y0 = row * CELL
  const T = 3        // border thickness in pixels
  const lim = CELL - 1   // skip 1px right/bottom transparent margin
  for (let y = 0; y < lim; y++) {
    for (let x = 0; x < lim; x++) {
      const onLeft   = x < T
      const onRight  = x >= lim - T
      const onTop    = y < T
      const onBottom = y >= lim - T
      let draw = onLeft || onRight
      if (side === 'top'    && onTop)    draw = true
      if (side === 'bottom' && onBottom) draw = true
      if (!draw) continue
      const p = ((y0 + y) * W + (x0 + x)) * 4
      pixels[p]     = r
      pixels[p + 1] = g
      pixels[p + 2] = b
      pixels[p + 3] = 255
    }
  }
}

for (let i = 0; i < COLORS.length; i++) {
  const c = COLORS[i]
  if (c.outline) fillCellOutline(i, c.outline, c.rgb[0], c.rgb[1], c.rgb[2])
  else           fillCell(i, c.rgb[0], c.rgb[1], c.rgb[2])
}

// PNG encoder
const scanlines = Buffer.alloc(H * (1 + W * 4))
for (let y = 0; y < H; y++) {
  const dst = y * (1 + W * 4)
  scanlines[dst] = 0
  pixels.copy(scanlines, dst + 1, y * W * 4, (y + 1) * W * 4)
}
const compressed = zlib.deflateSync(scanlines)
const SIG = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4)
ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
function crc32 (buf) {
  let crc = 0xFFFFFFFF
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i]
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1))
  }
  return (crc ^ 0xFFFFFFFF) >>> 0
}
function chunk (type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0)
  const tb = Buffer.from(type, 'ascii')
  const cb = Buffer.alloc(4); cb.writeUInt32BE(crc32(Buffer.concat([tb, data])), 0)
  return Buffer.concat([len, tb, data, cb])
}
const png = Buffer.concat([SIG, chunk('IHDR', ihdr), chunk('IDAT', compressed), chunk('IEND', Buffer.alloc(0))])
fs.writeFileSync(OUT, png)
console.log(`Wrote ${OUT} (${png.length} bytes, ${W}x${H} RGBA, ${CELL}x${CELL} cells, ${CELL/16}x scale)`)
console.log(`  ${COLORS.length} colored glyphs:`)
for (let i = 0; i < COLORS.length; i++) {
  const c = COLORS[i]
  const cp = (0xF800 + i).toString(16).toUpperCase()
  console.log(`    U+${cp}  ${c.name.padEnd(10)} rgb(${c.rgb.join(',')})`)
}
