'use strict'

const { hexToMc, DEFAULTS: COLOR_DEFAULTS } = require('./colors')

let cfg = null

const DEFAULTS = {
  brand: 'Paradox Network',
  primary: COLOR_DEFAULTS.primary,
  secondary: COLOR_DEFAULTS.secondary,
  glow: COLOR_DEFAULTS.glow,
  accent: '§7',
  highlight: '§f',
  enabledColor: '§a',
  disabledColor: '§c',
  bold: '§l',
  commands: { prefix: '?' },
  messages: { enabledSuffix: '§8ENABLED', disabledSuffix: '§8DISABLED' }
}

function resolveColor (key, fallbackHex) {
  const raw = t(key, fallbackHex)
  if (typeof raw === 'string' && raw.startsWith('§')) return raw
  return hexToMc(raw)
}

function init (config) {
  cfg = config
}

function t (key, fallback) {
  if (!cfg) return fallback
  const v = cfg.get('theme.' + key)
  return v === null || v === undefined ? fallback : v
}

const theme = {
  init,

  get brand () { return t('brand', DEFAULTS.brand) },
  get primary () { return resolveColor('primary', DEFAULTS.primary) },
  get secondary () { return resolveColor('secondary', DEFAULTS.secondary) },
  get glow () { return resolveColor('glow', DEFAULTS.glow) },
  get accent () { return t('accent', DEFAULTS.accent) },
  get highlight () { return t('highlight', DEFAULTS.highlight) },
  get enabledColor () { return t('enabledColor', DEFAULTS.enabledColor) },
  get disabledColor () { return t('disabledColor', DEFAULTS.disabledColor) },
  get bold () { return t('bold', DEFAULTS.bold) },
  get prefix () { return t('commands.prefix', DEFAULTS.commands.prefix) },
  get tag () { return `${this.primary}[Paradox]§r` },
  get label () { return `${this.primary}[Paradox]§r` },

  heading (text) {
    return String(text)
  },

  toggle (moduleName, enabled, extra) {
    const state = enabled ? 'On' : 'Off'
    let line = `${moduleName} -> ${state}`
    if (extra) line += ` ${String(extra).trim()}`
    return line
  },

  line (moduleName, body) {
    const text = String(body)
    if (!moduleName) return text
    return `${moduleName} ${text}`
  },

  status (enabled) {
    return enabled ? 'on' : 'off'
  },

  error (text) {
    return String(text)
  },

  arraylistLine (name) {
    return `§f${name}`
  },

  format (str, vars = {}) {
    if (typeof str !== 'string') return str
    return str
      .replace(/\{player\}/g, vars.player ?? 'Player')
      .replace(/\{prefix\}/g, this.prefix)
      .replace(/\{brand\}/g, this.brand)
      .replace(/\{count\}/g, vars.count ?? 0)
  }
}

module.exports = theme