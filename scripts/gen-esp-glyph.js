'use strict'

/**
 * gen-esp-glyph.js — builds resource_pack/font/glyph_F8.png
 *
 * Custom clean block icons for StorageESP (U+F800–F80A). Each cell is a
 * 32×32 mini block face with a dark outline and type-specific detail.
 */

const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

const CELL = 32
const W = CELL * 16
const H = CELL * 16
const OUT = path.join(__dirname, '..', 'resource_pack', 'font', 'glyph_F8.png')
const MARGIN = 3

const COLORS = [
  /* F800 */ { name: 'chest',     draw: 'chest' },
  /* F801 */ { name: 'barrel',    draw: 'barrel' },
  /* F802 */ { name: 'shulker',   draw: 'shulker' },
  /* F803 */ { name: 'hopper',    draw: 'hopper' },
  /* F804 */ { name: 'dropper',   draw: 'dropper' },
  /* F805 */ { name: 'dispenser', draw: 'dispenser' },
  /* F806 */ { name: 'furnace',   draw: 'furnace' },
  /* F807 */ { name: 'brewing',   draw: 'brewing' },
  /* F808 */ { name: 'beacon',    draw: 'beacon' },
  /* F809 */ { name: 'etable',    draw: 'etable' },
  /* F80A */ { name: 'bookshelf', draw: 'bookshelf' },
  /* F80B */ { name: 'spawner',   rgb: [230, 60, 60] },
  /* F80C */ { name: 'portal',    rgb: [180, 80, 230] },
  /* F80D */ { name: 'coal',      rgb: [60, 60, 60] },
  /* F80E */ { name: 'iron',      rgb: [220, 200, 170] },
  /* F80F */ { name: 'gold',      rgb: [255, 220, 60] },
  /* F810 */ { name: 'diamond',   rgb: [90, 230, 230] },
  /* F811 */ { name: 'emerald',   rgb: [60, 220, 100] },
  /* F812 */ { name: 'lapis',     rgb: [60, 110, 220] },
  /* F813 */ { name: 'redstone',  rgb: [220, 60, 60] },
  /* F814 */ { name: 'copper',    rgb: [220, 130, 80] },
  /* F815 */ { name: 'debris',    rgb: [120, 80, 60] },
  /* F816 */ { name: 'quartz',    rgb: [240, 235, 220] },
  /* F817 */ { name: 'player_rect_top',    rgb: [180, 80, 230], outline: 'top' },
  /* F818 */ { name: 'player_rect_bottom', rgb: [180, 80, 230], outline: 'bottom' },
  /* F819 */ { name: 'player_rect_mid',    rgb: [180, 80, 230], outline: 'middle' },
  /* F81A */ { name: 'netherwart', rgb: [140, 20, 20] }
]

const PALETTE = {
  outline: [18, 18, 22],
  chestBody: [196, 128, 42],
  chestLid: [158, 98, 30],
  chestLock: [220, 190, 60],
  barrelBody: [150, 98, 52],
  barrelRing: [110, 68, 34],
  shulkerBody: [142, 78, 142],
  shulkerLid: [186, 118, 186],
  hopperBody: [92, 92, 96],
  hopperMouth: [58, 58, 62],
  stone: [118, 118, 122],
  slot: [48, 48, 54],
  furnaceFire: [228, 118, 38],
  brewBase: [108, 108, 114],
  brewFlask: [196, 72, 196],
  brewLiquid: [88, 210, 88],
  beaconBase: [72, 72, 80],
  beaconBeam: [72, 220, 220],
  beaconCore: [240, 250, 255],
  etableBody: [88, 44, 132],
  etableTop: [168, 88, 210],
  etableBook: [240, 232, 200],
  shelfWood: [168, 128, 72],
  shelfBookA: [210, 72, 72],
  shelfBookB: [72, 128, 210],
  shelfBookC: [210, 196, 72]
}

const pixels = Buffer.alloc(W * H * 4, 0)

function setPx (x, y, rgb, a = 255) {
  if (x < 0 || y < 0 || x >= W || y >= H) return
  const p = (y * W + x) * 4
  pixels[p] = rgb[0]
  pixels[p + 1] = rgb[1]
  pixels[p + 2] = rgb[2]
  pixels[p + 3] = a
}

function fillRect (x0, y0, x1, y1, rgb) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) setPx(x, y, rgb)
  }
}

function cellOrigin (idx) {
  const col = idx % 16
  const row = Math.floor(idx / 16)
  return { x: col * CELL + MARGIN, y: row * CELL + MARGIN }
}

function cellInner (idx) {
  const { x, y } = cellOrigin(idx)
  return { x0: x, y0: y, x1: x + CELL - MARGIN * 2 - 2, y1: y + CELL - MARGIN * 2 - 2 }
}

function drawOutlinedBlock (idx, bodyRgb, detailFn) {
  const { x0, y0, x1, y1 } = cellInner(idx)
  fillRect(x0 - 1, y0 - 1, x1 + 1, y1 + 1, PALETTE.outline)
  fillRect(x0, y0, x1, y1, bodyRgb)
  if (detailFn) detailFn(x0, y0, x1, y1)
}

function drawChest (idx) {
  drawOutlinedBlock(idx, PALETTE.chestBody, (x0, y0, x1, y1) => {
    const lidY = y0 + Math.floor((y1 - y0) * 0.34)
    fillRect(x0, y0, x1, lidY, PALETTE.chestLid)
    fillRect(x0, lidY, x1, lidY, PALETTE.outline)
    const cx = Math.floor((x0 + x1) / 2)
    fillRect(cx - 1, lidY - 1, cx + 1, lidY + 2, PALETTE.chestLock)
  })
}

function drawBarrel (idx) {
  drawOutlinedBlock(idx, PALETTE.barrelBody, (x0, y0, x1, y1) => {
    const midY = Math.floor((y0 + y1) / 2)
    fillRect(x0 + 1, y0 + 2, x1 - 1, y0 + 3, PALETTE.barrelRing)
    fillRect(x0 + 1, midY - 1, x1 - 1, midY, PALETTE.barrelRing)
    fillRect(x0 + 1, y1 - 3, x1 - 1, y1 - 2, PALETTE.barrelRing)
  })
}

function drawShulker (idx) {
  drawOutlinedBlock(idx, PALETTE.shulkerBody, (x0, y0, x1, y1) => {
    const lidY = y0 + Math.floor((y1 - y0) * 0.38)
    fillRect(x0, y0, x1, lidY, PALETTE.shulkerLid)
    fillRect(x0, lidY, x1, lidY, PALETTE.outline)
    const cx = Math.floor((x0 + x1) / 2)
    fillRect(cx - 2, y0 + 2, cx + 2, y0 + 4, [255, 220, 255])
  })
}

function drawHopper (idx) {
  const { x0, y0, x1, y1 } = cellInner(idx)
  fillRect(x0 - 1, y0 - 1, x1 + 1, y1 + 1, PALETTE.outline)
  const mouthY = y0 + 3
  const neckY = y0 + 9
  fillRect(x0 + 2, y0, x1 - 2, mouthY, PALETTE.hopperMouth)
  fillRect(x0 + 5, mouthY, x1 - 5, neckY, PALETTE.hopperBody)
  fillRect(x0 + 2, neckY, x1 - 2, y1, PALETTE.hopperBody)
}

function drawMachine (idx, withSlot) {
  drawOutlinedBlock(idx, PALETTE.stone, (x0, y0, x1, y1) => {
    if (withSlot) {
      const sx0 = x0 + 5
      const sy0 = y0 + 5
      fillRect(sx0, sy0, x1 - 5, y1 - 5, PALETTE.slot)
      fillRect(sx0 - 1, sy0 - 1, x1 - 4, sy0 - 1, PALETTE.outline)
    }
  })
}

function drawFurnace (idx) {
  drawOutlinedBlock(idx, PALETTE.stone, (x0, y0, x1, y1) => {
    fillRect(x0 + 4, y1 - 7, x1 - 4, y1 - 2, PALETTE.furnaceFire)
    fillRect(x0 + 4, y1 - 8, x1 - 4, y1 - 8, PALETTE.outline)
  })
}

function drawBrewing (idx) {
  drawOutlinedBlock(idx, PALETTE.brewBase, (x0, y0, x1, y1) => {
    const cx = Math.floor((x0 + x1) / 2)
    fillRect(cx - 3, y0 + 2, cx + 3, y0 + 8, PALETTE.brewFlask)
    fillRect(cx - 2, y0 + 4, cx + 2, y0 + 7, PALETTE.brewLiquid)
    fillRect(cx - 1, y0 + 1, cx + 1, y0 + 2, PALETTE.brewFlask)
  })
}

function drawBeacon (idx) {
  drawOutlinedBlock(idx, PALETTE.beaconBase, (x0, y0, x1, y1) => {
    const cx = Math.floor((x0 + x1) / 2)
    fillRect(cx - 2, y0 + 2, cx + 2, y1 - 3, PALETTE.beaconBeam)
    fillRect(cx - 1, y0 + 3, cx + 1, y0 + 6, PALETTE.beaconCore)
  })
}

function drawEtable (idx) {
  drawOutlinedBlock(idx, PALETTE.etableBody, (x0, y0, x1, y1) => {
    fillRect(x0 + 2, y0 + 2, x1 - 2, y0 + 5, PALETTE.etableTop)
    fillRect(x0 + 5, y0 + 7, x1 - 3, y1 - 3, PALETTE.etableBook)
    fillRect(x0 + 5, y0 + 7, x0 + 6, y1 - 3, PALETTE.outline)
  })
}

function drawBookshelf (idx) {
  drawOutlinedBlock(idx, PALETTE.shelfWood, (x0, y0, x1, y1) => {
    const rowH = Math.floor((y1 - y0) / 3)
    for (let r = 0; r < 3; r++) {
      const ry = y0 + 2 + r * (rowH + 1)
      fillRect(x0 + 2, ry, x0 + 5, ry + rowH - 1, PALETTE.shelfBookA)
      fillRect(x0 + 7, ry, x0 + 11, ry + rowH - 1, PALETTE.shelfBookB)
      fillRect(x0 + 13, ry, x1 - 2, ry + rowH - 1, PALETTE.shelfBookC)
    }
  })
}

const DRAWERS = {
  chest: drawChest,
  barrel: drawBarrel,
  shulker: drawShulker,
  hopper: drawHopper,
  dropper: (i) => drawMachine(i, true),
  dispenser: (i) => drawMachine(i, true),
  furnace: drawFurnace,
  brewing: drawBrewing,
  beacon: drawBeacon,
  etable: drawEtable,
  bookshelf: drawBookshelf
}

function fillCell (idx, r, g, b) {
  const col = idx % 16
  const row = Math.floor(idx / 16)
  const x0 = col * CELL
  const y0 = row * CELL
  for (let y = 0; y < CELL - 1; y++) {
    for (let x = 0; x < CELL - 1; x++) {
      setPx(x0 + x, y0 + y, [r, g, b])
    }
  }
}

function fillCellOutline (idx, side, r, g, b) {
  const col = idx % 16
  const row = Math.floor(idx / 16)
  const x0 = col * CELL
  const y0 = row * CELL
  const T = 3
  const lim = CELL - 1
  for (let y = 0; y < lim; y++) {
    for (let x = 0; x < lim; x++) {
      const onLeft = x < T
      const onRight = x >= lim - T
      const onTop = y < T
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
  if (c.draw && DRAWERS[c.draw]) DRAWERS[c.draw](i)
  else if (c.outline) fillCellOutline(i, c.outline, c.rgb[0], c.rgb[1], c.rgb[2])
  else if (c.rgb) fillCell(i, c.rgb[0], c.rgb[1], c.rgb[2])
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
for (let i = 0; i < COLORS.length; i++) {
  const c = COLORS[i]
  const cp = (0xF800 + i).toString(16).toUpperCase()
  console.log(`  U+${cp}  ${c.name}`)
}