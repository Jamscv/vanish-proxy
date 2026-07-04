'use strict'

const theme = require('./theme')

function tag () {
  return `${theme.primary}[Paradox]§r`
}

function stripFormatting (text) {
  return String(text)
    .replace(/§#([0-9A-Fa-f]{6})/g, '')
    .replace(/§[0-9a-z]/gi, '')
    .replace(/§[K-Ok-Or]/g, '')
}

function formatSystemText (text) {
  if (text == null) return ''
  if (typeof text !== 'string') text = String(text)

  const lines = text.split('\n')
  return lines.map((line) => {
    if (!line.trim()) return line
    if (line.includes('[Paradox]')) {
      const tagEnd = line.indexOf(']§r')
      if (tagEnd === -1) return stripFormatting(line)
      return line.slice(0, tagEnd + 3) + stripFormatting(line.slice(tagEnd + 3))
    }
    return `${tag()} ${stripFormatting(line)}`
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