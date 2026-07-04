'use strict'

const theme = require('./theme')

function tag () {
  return `${theme.primary}[Paradox]§r`
}

function softenGray (text) {
  const primary = theme.primary
  const secondary = theme.secondary
  return String(text)
    .replace(/[━»⚔✓☠🎲✦→]/g, '')
    .replace(/§#([0-9A-Fa-f]{6})/g, (match) => match)
    .replace(/§([0-9a-fk-or])/gi, (match, code) => {
      const c = code.toLowerCase()
      if (c === 'a' || c === 'c' || c === '7' || c === '8' || c === 'f' || c === 'l' || c === 'r') return match
      if (match === primary || match === secondary || match === theme.glow) return match
      return secondary
    })
}

function formatSystemText (text) {
  if (text == null) return ''
  if (typeof text !== 'string') text = String(text)
  if (text.includes('[Paradox]')) return softenGray(text)

  const lines = text.split('\n')
  return lines.map((line) => {
    if (!line.trim()) return line
    return `${tag()} ${softenGray(line)}`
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