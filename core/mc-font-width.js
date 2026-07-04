'use strict'

// Minecraft default font advance widths (px @ scale 1).
const WIDTH = {
  ' ': 4, '!': 2, '"': 5, '#': 6, '$': 6, '%': 6, '&': 6, "'": 3,
  '(': 5, ')': 5, '*': 5, '+': 6, ',': 2, '-': 6, '.': 2, '/': 6,
  '0': 6, '1': 6, '2': 6, '3': 6, '4': 6, '5': 6, '6': 6, '7': 6,
  '8': 6, '9': 6, ':': 2, ';': 2, '<': 5, '=': 6, '>': 5, '?': 6,
  '@': 7, 'A': 6, 'B': 6, 'C': 6, 'D': 6, 'E': 6, 'F': 6, 'G': 6,
  'H': 6, 'I': 4, 'J': 6, 'K': 6, 'L': 6, 'M': 6, 'N': 6, 'O': 6,
  'P': 6, 'Q': 6, 'R': 6, 'S': 6, 'T': 6, 'U': 6, 'V': 6, 'W': 6,
  'X': 6, 'Y': 6, 'Z': 6, '[': 4, '\\': 6, ']': 4, '^': 6, '_': 6,
  '`': 3, 'a': 6, 'b': 6, 'c': 6, 'd': 6, 'e': 6, 'f': 5, 'g': 6,
  'h': 6, 'i': 2, 'j': 6, 'k': 5, 'l': 3, 'm': 6, 'n': 6, 'o': 6,
  'p': 6, 'q': 6, 'r': 6, 's': 6, 't': 4, 'u': 6, 'v': 6, 'w': 6,
  'x': 6, 'y': 6, 'z': 6, '{': 5, '|': 2, '}': 5, '~': 7,
  '▌': 2,
  '·': 2
}

const SUFFIX_WIDTH = 2

function stripFormat (text) {
  return String(text)
    .replace(/§#[0-9A-Fa-f]{6}/g, '')
    .replace(/§[0-9a-fk-or]/gi, '')
}

function measureText (text) {
  let w = 0
  for (const ch of stripFormat(text)) w += WIDTH[ch] ?? 6
  return w
}

/** Gap filler between name and suffix (Lifeboat trims spaces — use dark narrow ticks). */
function padGapPixels (pixels) {
  let left = Math.max(0, pixels)
  let out = ''
  while (left >= 6) {
    out += '§8···§f'
    left -= 6
  }
  if (left >= 4) {
    out += '§8··§f'
    left -= 4
  }
  if (left >= 3) {
    out += '§8\'§f'
    left -= 3
  }
  if (left >= 2) {
    out += '§8:§f'
    left -= 2
  }
  return out
}

function lineTotalWidth (name, gap) {
  return measureText(name) + measureText(gap) + SUFFIX_WIDTH
}

/**
 * Pad between name and suffix so every ▌ shares the same right edge.
 * formatLine(name, gapText) should return the full formatted line.
 */
function alignArraylistLines (names, formatLine) {
  if (!names.length) return []
  const colW = Math.max(...names.map(measureText))
  const rows = names.map((name) => ({
    name,
    gap: padGapPixels(colW - measureText(name))
  }))

  let target = Math.max(...rows.map((r) => lineTotalWidth(r.name, r.gap)))
  for (let guard = 0; guard < 16; guard++) {
    const ok = rows.every((r) => {
      const deficit = target - lineTotalWidth(r.name, r.gap)
      return deficit === 0 || deficit >= 2
    })
    if (ok) break
    target++
  }

  return rows.map((r) => {
    const deficit = target - lineTotalWidth(r.name, r.gap)
    const gap = deficit > 0 ? r.gap + padGapPixels(deficit) : r.gap
    return formatLine(r.name, gap)
  })
}

function padLineToWidth (line, targetWidth) {
  let w = measureText(line)
  if (w >= targetWidth) return line
  let prefix = ''
  while (w + 4 <= targetWidth) {
    prefix += ' '
    w += 4
  }
  return prefix + line
}

function alignLinesRight (lines) {
  if (!lines.length) return lines
  const maxW = Math.max(...lines.map(measureText))
  return lines.map((line) => padLineToWidth(line, maxW))
}

module.exports = {
  measureText,
  padGapPixels,
  alignArraylistLines,
  alignLinesRight,
  SUFFIX_WIDTH
}