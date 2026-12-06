'use strict'

/**
 * Vanish Proxy Module Loader (Meteor-style)
 * Modules are discovered from this directory and loaded once.
 */

const fs = require('fs')
const path = require('path')

const MODULES_DIR = __dirname
const { createLogger } = require('../core/logger')
const loaded = []
const logger = createLogger('Vanish Proxy')

const DISABLED = new Set([
  'loader.js',
  'lbreach.js',
  'pickaxespoof.js',
  'hurtmessages.js'
  
])

let bootstrapped = false

function loadModuleFile (file, relay, config, log) {
  const full = path.join(MODULES_DIR, file)
  try {
    delete require.cache[require.resolve(full)]
    const mod = require(full)
    if (!mod.name) return false

    loaded.push(mod)
    if (typeof mod.onEnable === 'function') {
      mod.onEnable(relay, config, log)
    }
    console.log(`${'\x1b[34m'}[Modules]${'\x1b[0m'} Loaded ${mod.name}`)
    return true
  } catch (err) {
    console.error(`[Modules] Failed to load ${file}:`, err.message)
    return false
  }
}

function loadModules (relay, config, log = logger) {
  if (bootstrapped) return

  const files = fs.readdirSync(MODULES_DIR).filter(f =>
    f.endsWith('.js') && !DISABLED.has(f)
  )

  // chat-commands.js must load first — re-requiring it later wipes the command
  // registry and drops commands registered by modules sorted before it (autoeat, arraylist).
  const CHAT_COMMANDS = 'chat-commands.js'
  if (files.includes(CHAT_COMMANDS)) {
    loadModuleFile(CHAT_COMMANDS, relay, config, log)
  }

  for (const file of files) {
    if (file === CHAT_COMMANDS) continue
    loadModuleFile(file, relay, config, log)
  }

  bootstrapped = true

  console.log(`${'\x1b[90m'}${loaded.length} modules ready${'\x1b[0m'}\n`)
}

function ensurePlayerModules (player, relay, config, log = logger) {
  if (!config.get('features.enableModules')) return false
  if (player._paradoxModulesBound) return false
  player._paradoxModulesBound = true
  runOnPlayer(player, relay, config, log)
  return true
}

function runOnPlayer (player, relay, config, log = logger) {
  try {
    const { installSafePacketHooks } = require('../core/safe-packet-hooks')
    installSafePacketHooks(player, log)
  } catch (_) {}

  try {
    const { bindVisitCapture } = require('../core/visit-frame')
    bindVisitCapture(player)
  } catch (_) {}

  for (const mod of [...loaded]) {
    if (typeof mod.onPlayer === 'function') {
      try {
        mod.onPlayer(player, relay, config, log)
      } catch (e) {
        log.error(`${mod.name}.onPlayer: ${e.message}`)
      }
    }
  }

  try {
    const tp = require('../core/tp')
    tp.bind(player)
  } catch (_) {}
}

function getLoadedModules () {
  return loaded
}

function discoverModules () {
  return fs.readdirSync(MODULES_DIR).filter(file => file.endsWith('.js') && !DISABLED.has(file)).flatMap(file => {
    const source = fs.readFileSync(path.join(MODULES_DIR, file), 'utf8')
    const name = source.match(/name:\s*['"]([^'"]+)['"]/)?.[1]
    if (!name) return []
    return [{ id: path.basename(file, '.js'), name, description: source.match(/description:\s*['"]([^'"]*)['"]/)?.[1] || '', category: source.match(/category:\s*['"]([^'"]+)['"]/)?.[1] || null, settings: [], keybind: null, available: loaded.some(mod => mod.name === name), enabled: false }]
  })
}

module.exports = { loadModules, runOnPlayer, ensurePlayerModules, getLoadedModules, discoverModules }
