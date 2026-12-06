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
const { controls } = require('../core/module-controls')
const pendingKinds = {
  'account-link': 'service', autochest: 'switch', 'chat-commands': 'service',
  creativefly: 'client', fly: 'client', infinitereach: 'switch',
  noclip: 'client', 'ore-tracker': 'service', tpaura: 'switch'
}
const pendingReasons = {
  'account-link': 'Account-link service; no on/off state.',
  autochest: 'Teleport behavior needs private-server gameplay validation.',
  blocktp: 'Coordinate/block action, not a toggle.',
  'chat-commands': 'Command infrastructure; always available.',
  config: 'Save/load service; no module state.',
  creativefly: 'Double-tap flight and client abilities need direct client validation.',
  fly: 'Client movement input needs direct gameplay validation.',
  infinitereach: 'Current behavior suppresses movement corrections; control remains unavailable.',
  noclip: 'Client movement and abilities need direct client validation.',
  'ore-tracker': 'Internal chunk scanner; no on/off command.',
  surfacetp: 'Teleport action needs private-server gameplay validation.',
  tp: 'Coordinate action, not a toggle.',
  tpaura: 'Teleport and attack behavior needs private-server gameplay validation.',
  automine: 'Unavailable through the proxy: normal block breaking and region permissions are authoritative on the destination. The historical implementation used teleport and movement manipulation. Original settings are shown read-only.'
}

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
  const inventory = fs.readdirSync(MODULES_DIR).filter(file => file.endsWith('.js') && !DISABLED.has(file)).flatMap(file => {
    const source = fs.readFileSync(path.join(MODULES_DIR, file), 'utf8')
    const name = source.match(/name:\s*['"]([^'"]+)['"]/)?.[1]
    if (!name) return []
    const id = path.basename(file, '.js')
    const control = controls[id]
    return [{ id, name, description: source.match(/description:\s*['"]([^'"]*)['"]/)?.[1] || '', category: source.match(/category:\s*['"]([^'"]+)['"]/)?.[1] || null,
      kind: control?.kind || pendingKinds[id] || 'service',
      settings: control?.settings?.map(({ flag, source, ...setting }) => source
        ? { ...setting, options: require(`./${source}`).typeOptions }
        : setting) || [],
      actions: control?.actions?.map(action => ({ ...action, fields: action.fields.map(({ flag, ...field }) => field) })) || [],
      keybind: null, available: !!control, pendingReason: control ? null : pendingReasons[id] || null, enabled: false }]
  })
  return [...inventory,
    { id: 'automine', name: 'AutoMine', category: 'World', kind: 'switch', available: false,
      settings: [
        { id: 'filter', type: 'text', maxLength: 64, default: 'iron', description: 'Original block-name filter.' },
        { id: 'minVein', type: 'integer', min: 1, step: 1, default: 1, description: 'Original minimum connected vein size (positive integer).' },
        { id: 'pickup', type: 'boolean', default: true, description: 'Original pickup option.' }
      ],
      description: 'Archived AutoMine settings; no automatic mining is performed.',
      pendingReason: pendingReasons.automine },
  ]
}

module.exports = { loadModules, runOnPlayer, ensurePlayerModules, getLoadedModules, discoverModules }
