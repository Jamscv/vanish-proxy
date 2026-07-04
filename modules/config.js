'use strict'

const fs = require('fs')
const path = require('path')
const { registerCommand, sendMessage } = require('./chat-commands')
const theme = require('../core/theme')
const { usageConfig } = require('../core/command-enums')

const CONFIG_DIR = path.join(__dirname, '..', 'player-configs')
try { fs.mkdirSync(CONFIG_DIR, { recursive: true }) } catch (_) {}

const KEYS = [
  '_disablerEnabled',
  '_arraylistEnabled',
  '_flyEnabled', '_flySpeed',
  '_cflyEnabled', '_cflySpeed',
  '_noclipEnabled', '_noclipSpeed', '_noclipVerticalSpeed',
  '_nofallEnabled',
  '_fbEnabled',
  '_tracersEnabled', '_tracersRange',
  '_seEnabled', '_seTracersEnabled', '_seRange', '_seTypes',
  '_kaEnabled', '_killauraRange',
  '_infinitereachEnabled',
  '_tpauraEnabled',
  '_automineEnabled', '_amFilter',
  '_surfaceTpY',
  '_radarEnabled',
  '_chestTpEnabled',
  '_hurtMessagesEnabled',
  '_pickaxeSpoofEnabled'
]

const PRESETS = {
  paradox: {
    label: 'Paradox preset',
    flags: {
      _fbEnabled: true,
      _cflyEnabled: true,
      _cflySpeed: 6,
      _nofallEnabled: true,
      _tracersEnabled: true,
      _seEnabled: true,
      _arraylistEnabled: true
    }
  }
}

function configPath (name) {
  return path.join(CONFIG_DIR, `${name.toLowerCase().replace(/[^a-z0-9_-]/g, '_')}.json`)
}

function save (player) {
  const name = player.profile?.name
  if (!name) return false
  const data = {}
  for (const key of KEYS) {
    if (player[key] !== undefined) data[key] = player[key]
  }
  try {
    fs.writeFileSync(configPath(name), JSON.stringify(data, null, 2))
    return true
  } catch (e) {
    console.error('[Config] save failed:', e.message)
    return false
  }
}

function load (player) {
  const name = player.profile?.name
  if (!name) return false
  const fp = configPath(name)
  if (!fs.existsSync(fp)) return false
  try {
    const data = JSON.parse(fs.readFileSync(fp, 'utf8'))
    for (const key of KEYS) {
      if (key in data) player[key] = data[key]
    }
    return true
  } catch (e) {
    console.error('[Config] load failed:', e.message)
    return false
  }
}

function reset (player) {
  const name = player.profile?.name
  if (!name) return false
  try { fs.unlinkSync(configPath(name)); return true } catch (_) { return false }
}

function applyPreset (player, presetName) {
  const preset = PRESETS[presetName.toLowerCase()]
  if (!preset) return null
  const applied = []
  for (const [flag, value] of Object.entries(preset.flags)) {
    player[flag] = value
    applied.push(flag.replace(/^_/, '').replace(/Enabled$/, ''))
  }
  return { label: preset.label, applied }
}

function listSaved (player) {
  const name = player.profile?.name
  if (!name) return null
  const fp = configPath(name)
  if (!fs.existsSync(fp)) return null
  try {
    const data = JSON.parse(fs.readFileSync(fp, 'utf8'))
    return Object.entries(data)
      .filter(([k, v]) => v !== false && v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0))
      .map(([k, v]) => `  ${theme.secondary}${k.replace(/^_/, '')} ${theme.accent}= ${theme.highlight}${typeof v === 'object' ? JSON.stringify(v) : v}`)
      .join('\n')
  } catch (_) { return null }
}

module.exports = {
  name: 'Config',
  description: 'Auto-save/load module settings per player',

  onPlayer (player, relay) {
    player.on('clientbound', (data) => {
      if (data.name === 'start_game') {
        setTimeout(() => {
          if (load(player)) {
            sendMessage(player, theme.line('Config', 'settings loaded'))
          }
        }, 1500)
      }
    })
    player.on('close', () => {
      save(player)
    })
  },

  onEnable (relay) {
    registerCommand('config', 'Save/load module settings (.config save/load/reset/list/presets)', (player, args) => {
      const arg = (args[0] || '').toLowerCase()
      if (arg === 'save') {
        save(player)
        sendMessage(player, theme.toggle('Config', true, 'saved'))
      } else if (arg === 'load') {
        const presetName = (args[1] || '').toLowerCase()
        if (presetName) {
          const result = applyPreset(player, presetName)
          if (result) {
            sendMessage(player, theme.toggle('Config', true, `${result.label}: ${result.applied.join(', ')}`))
          } else if (load(player)) {
            sendMessage(player, theme.toggle('Config', true, 'loaded'))
          } else {
            sendMessage(player, theme.error(`No preset or save: ${presetName}`))
          }
        } else if (load(player)) {
          sendMessage(player, theme.toggle('Config', true, 'loaded'))
        } else {
          sendMessage(player, theme.error('No saved config'))
        }
      } else if (arg === 'presets') {
        const lines = [theme.heading('Config Presets')]
        for (const [name, p] of Object.entries(PRESETS)) {
          lines.push(`  ${theme.secondary}${name} ${theme.accent}— ${theme.highlight}${p.label}`)
        }
        sendMessage(player, lines.join('\n'))
      } else if (arg === 'reset') {
        reset(player)
        sendMessage(player, theme.line('Config', 'deleted'))
      } else if (arg === 'list') {
        const l = listSaved(player)
        if (!l) sendMessage(player, theme.error('No saved config'))
        else sendMessage(player, theme.heading('Saved Config') + '\n' + l)
      } else {
        sendMessage(player, theme.line('Config', '.config save/load [preset]/reset/list/presets'))
      }
    }, usageConfig())
  }
}