'use strict'

const theme = require('./theme')

/** Standard § codes only — §# hex colors can force the glyph/custom font in chat. */
function systemTagColor () {
  const c = theme.primary
  if (typeof c === 'string' && /^§[0-9a-f]$/i.test(c)) return c
  return '§9'
}

function tag () {
  return `${systemTagColor()}[Paradox]§r§f`
}

function stripFormatting (text) {
  return String(text)
    .replace(/[\uF800-\uF8FF]/g, '')
    .replace(/§#[0-9A-Fa-f]{6}/g, '')
    .replace(/§./g, '')
    .replace(/§/g, '')
}

function formatSystemText (text) {
  if (text == null) return ''
  if (typeof text !== 'string') text = String(text)

  const lines = text.split('\n')
  return lines.map((line) => {
    if (!line.trim()) return line
    let body = line
    if (line.includes('[Paradox]')) {
      const tagEnd = line.indexOf(']§r')
      body = tagEnd === -1 ? line : line.slice(tagEnd + 3)
    }
    return `${tag()} ${stripFormatting(body).trimStart()}`
  }).join('\n')
}

function sendSystemChat (player, text) {
  if (!player || typeof player.queue !== 'function') return
  player.queue('text', {
    type: 'system',
    needs_translation: false,
    category: 0,
    message: formatSystemText(text),
    xuid: '',
    platform_chat_id: '',
    has_filtered_message: false
  })
}

module.exports = { sendSystemChat, formatSystemText, get tag () { return tag() } }