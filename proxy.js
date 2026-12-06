'use strict'

/**
 * ═══════════════════════════════════════════════════════════════════════════
 *                           VANISH PROXY
 *                    Dark Blue • White • Polished • Animated
 * ═══════════════════════════════════════════════════════════════════════════
 */

process.env.DEBUG = ''
process.removeAllListeners('warning')

// Apply silver-proxy style auth patches (lenient loginVerify + guards)
// This prevents "Server authentication error" on client logins
const managed = process.argv.includes('--managed') && typeof process.send === 'function'
const report = (event) => {
  if (managed && process.connected) process.send(event)
}
if (managed) {
  try {
    require('./core/managed-bedrock').verifyLibrary()
  } catch {
    report({ type: 'error', code: 'library_modified' })
    process.disconnect()
    process.exitCode = 1
    return
  }
} else if (process.env.VANISH_LEGACY_PATCHES === '1') {
  require('./core/ensure-patches')
}

const { Relay } = require('bedrock-protocol')
const { Config } = require('./core/config')
const { printParadoxBanner } = require('./core/banner')
const { loadModules, ensurePlayerModules } = require('./modules/loader')

const path = require('path')
const fs = require('fs')

const config = new Config('./config.json')
const theme = require('./core/theme')
theme.init(config)

// ─── Pack injection (copied from Meteor for Lifeboat compatibility) ────────
const PACK_ZIP = path.join(__dirname, 'vanish-proxy-pack.zip')

const PACK_REBUILD_SOURCES = [
  path.join(__dirname, 'scripts', 'build-pack.js'),
  path.join(__dirname, 'scripts', 'gen-esp-glyph.js'),
  path.join(__dirname, 'resource_pack', 'font', 'glyph_F8.png'),
  path.join(__dirname, 'resource_pack', 'font', 'font_metadata.json'),
  path.join(__dirname, 'resource_pack', 'ui', 'hud_screen.json'),
  path.join(__dirname, 'config.json')
]

function needsPackBuild () {
  if (process.env.PARADOX_REBUILD_PACK === '1') return true
  if (!fs.existsSync(PACK_ZIP)) return true
  let zipMtime = 0
  try { zipMtime = fs.statSync(PACK_ZIP).mtimeMs } catch (e) { return true }
  for (const src of PACK_REBUILD_SOURCES) {
    try {
      if (fs.existsSync(src) && fs.statSync(src).mtimeMs > zipMtime) return true
    } catch (e) { /* ignore */ }
  }
  return false
}

if (!managed && needsPackBuild()) {
  try {
    require('./scripts/build-pack')
  } catch (e) {
    console.warn('[Pack] auto-build failed (will use existing zip if present):', e.message)
  }
}

const packInjector = require('./core/pack-injector')
const {
  playerNeedsPackForPlayer,
  markPlayerHasPackForPlayer,
  attachPackStack,
  getPlayerPackKey
} = packInjector
const { createHandlePackDownload } = require('./core/pack-download')
const { createLogger } = require('./core/logger')
const packLogger = createLogger('Vanish Proxy')

const relay = new Relay({
  version: config.get('proxy.version'),
  host: config.get('proxy.host'),
  port: config.get('proxy.port'),

  destination: {
    host: config.get('destination.host'),
    port: config.get('destination.port'),
    offline: config.get('destination.offline')
  },

  offline: !managed,

  // raknet-native caps connections at 3 by default — set maxPlayers so the
  // proxy doesn't report "full" at 3 players and allows up to 100 to join.
  // (Same as Meteor proxy)
  maxPlayers: config.get('proxy.maxPlayers') || 100,

  motd: {
    motd: config.get('proxy.motd'),
    levelName: config.get('proxy.levelName')
  },

  profilesFolder: './auth_tokens',

  onMsaCode (data, player) {
    if (player && player.disconnect) {
      player.disconnect(
        '§1Vanish Proxy — First-time login\n\n' +
        '§7Visit §fmicrosoft.com/link\n' +
        `§7Enter code §f${data.user_code}\n` +
        '§7Sign in, then reconnect to join.'
      )
    }
  }
})

const handlePackDownload = createHandlePackDownload({
  packInjector,
  markPlayerHasPackForPlayer,
  config,
  logger: packLogger,
  theme
})

const {
  resolvePlayerAccess,
  isAccountPlayAuthorized,
  ensureMicrosoftAuth,
  disconnectForJoinLink
} = require('./core/player-access')
const { getAuthDir, hasLiveToken } = require('./core/ms-auth-cache')
const accountLinkMod = require('./modules/account-link')

// ─── Pack injection override (Meteor style for Lifeboat) ───────────────────
const managedPlayers = new WeakMap()
let nextPlayerId = 0

const originalOpenUpstream = relay.openUpstreamConnection.bind(relay)

relay.openUpstreamConnection = async function (player, clientAddr) {
  const name = player.profile?.name || 'Unknown'
  report({ type: 'stage', stage: 'login_verified' })

  const access = resolvePlayerAccess(player)
  const needsLinkLobby = !isAccountPlayAuthorized(access.account)

  // Minecraft link happens in void lobby — don't require Microsoft auth yet
  if (managed && !config.get('destination.offline')) {
    const incomingXuid = String(player.profile?.xuid || '')
    const linkedXuid = String(access.account?.microsoft?.xuid || '')
    if (!access.authorized || !incomingXuid || incomingXuid === '0' ||
        incomingXuid !== linkedXuid || !hasLiveToken(incomingXuid, getAuthDir(config))) {
      report({ type: 'stage', stage: 'identity_or_cache_rejected' })
      player.disconnect('§cLink and verify the same Microsoft gamertag in the Vanish Proxy portal first.')
      return
    }
  } else if (!needsLinkLobby) {
    const authed = await ensureMicrosoftAuth(player, config)
    if (!authed) {
      console.log(`[Access] Microsoft auth required for ${name}`)
      return
    }
  }

  if (!managed && !needsLinkLobby && config.get('features.enablePackInjection') && playerNeedsPackForPlayer(player)) {
    const packKey = getPlayerPackKey(player)
    console.log(`[Pack] Phase 1 download for ${name} (${packKey || 'no-key'})`)
    handlePackDownload(player)
    return
  }

  player._paradoxAccount = access.account
  player._paradoxAuthorized = access.authorized
  player._paradoxLinked = !!access.account?.minecraft?.name

  if (!access.authorized) {
    console.log(`[Access] Link code disconnect for ${name} (not linked/whitelisted)`)
    disconnectForJoinLink(player)
    return
  }

  if (!managed && config.get('features.enablePackInjection')) {
    attachPackStack(player)
    console.log(`[Pack] Phase 2 play for ${name} — connecting upstream`)
  }

  if (!managed) ensurePlayerModules(player, relay, config, packLogger)

  report({ type: 'connecting', id: managedPlayers.get(player) })
  try {
    return await originalOpenUpstream(player, clientAddr)
  } catch (error) {
    if (!managed) throw error
    report({ type: 'error', code: 'upstream' })
    player.disconnect('Upstream connection failed.')
  }
}

// Handle upstream auth / connection errors gracefully (e.g. Microsoft 429 rate limits)
relay.on('error', (err) => {
  report({ type: 'error', code: 'upstream' })
  const msg = (err && err.message) || String(err)
  if (msg.includes('429') || msg.includes('Too Many Requests')) {
    console.error('[Auth] Microsoft is rate-limiting auth requests (429).')
    console.error('       This usually happens with destination.offline=false + rapid connects or bad caches in auth_tokens/.')
    console.error('       For Lifeboat (premium), offline:false + valid auth_tokens/ is required. Wait or clear stale caches if rate limited.')
  } else {
    console.error('[Relay error]', msg)
  }
})

// Load modules early
if (!managed) loadModules(relay, config)
if (managed) {
  relay.on('join', player => report({ type: 'connected', id: managedPlayers.get(player) }))
}

// Ensure accurate player counts in server list / MOTD.
// Use the real clients map (prevents phantom "3 online" or "full" when empty).
// Combined with maxPlayers this lets 100+ join cleanly (meteor-style).
const origGetAdvertisement = relay.getAdvertisement.bind(relay)
relay.getAdvertisement = function () {
  const ad = origGetAdvertisement()
  try {
    const realCount = Object.keys(this.clients || {}).length
    ad.playersOnline = realCount
    // also keep clientCount in sync
    this.clientCount = realCount
  } catch (_) {}
  return ad
}

function refreshPlayerAccess (player) {
  if (!player || typeof player.on !== 'function') return null
  const access = resolvePlayerAccess(player)
  player._paradoxAccount = access.account
  player._paradoxAuthorized = access.authorized
  player._paradoxLinked = !!access.account?.minecraft?.name
  return access
}

function tryBindPlayerModules (player) {
  if (!refreshPlayerAccess(player)) return
  ensurePlayerModules(player, relay, config, packLogger)
}

relay.on('connect', (player) => {
  report({ type: 'stage', stage: 'raknet_connected' })
  const ip = (player.connection?.address || '').split('/')[0] || 'unknown'

  const banned = config.get('security.bannedIPs', [])
  if (banned.includes(ip)) {
    player.disconnect('§cYou are banned from Vanish Proxy.')
    return
  }

  refreshPlayerAccess(player)
  if (managed) {
    managedPlayers.set(player, ++nextPlayerId)
    const id = managedPlayers.get(player)
    report({ type: 'player', id })
    player.once('close', () => report({ type: 'left', id }))
  }

  if (typeof accountLinkMod.onPlayer === 'function') {
    accountLinkMod.onPlayer(player)
  }

  // login/join emit with non-player args — always close over the RelayPlayer.
  if (!managed) {
    player.once('login', () => tryBindPlayerModules(player))
    player.once('join', () => tryBindPlayerModules(player))
  }

  // Keep MOTD / player count fresh in server list pings
  try { relay.raknet?.updateAdvertisement?.() } catch (_) {}
  player.on('close', () => {
    try { relay.raknet?.updateAdvertisement?.() } catch (_) {}
  })
})

async function listen () {
  let nethernetTransport
  try {
    if (managed) await require('./core/managed-bedrock').checkPort(config.get('proxy.host'), config.get('proxy.port'))
    await relay.listen()
    if (managed) {
      nethernetTransport = await require('./core/nethernet-relay-transport').startNetherNetRelay(relay, {
        host: config.get('proxy.host'),
        port: config.get('proxy.port'),
        udpPort: config.get('proxy.nethernetUdpPort') || 19134,
        version: config.get('proxy.version'),
        log: message => console.error(`[NetherNet] ${message}`)
      })
    }
    report({ type: 'listening' })
  } catch (error) {
    nethernetTransport?.close()
    if (relay.raknet) await relay.close()
    report({ type: 'error', code: error.code === 'EADDRINUSE' ? 'port_in_use' : 'listen_failed' })
    console.error('[Relay]', error.message)
    if (managed && process.connected) process.disconnect()
    process.exitCode = 1
    return
  }
  printParadoxBanner({
    protocol: config.get('proxy.version'),
    host: config.get('proxy.host'),
    port: config.get('proxy.port'),
    target: `${config.get('destination.host')}:${config.get('destination.port')}`,
    prefix: config.get('theme.prefix'),
    maxPlayers: config.get('proxy.maxPlayers')
  })
  if (managed) process.once('disconnect', () => nethernetTransport?.close())
}

if (managed) {
  const stop = () => {
    if (relay.raknet) relay.close()
    setTimeout(() => process.exit(0), 200)
  }
  process.once('disconnect', stop)
}
listen()
