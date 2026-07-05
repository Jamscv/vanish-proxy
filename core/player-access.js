'use strict'

const fs = require('fs')
const path = require('path')
const {
  findAccountByMinecraft,
  findArmedLinkForGamertag,
  createJoinLinkCode
} = require('./account-store')

function playerProfile (player) {
  const p = player?.profile || {}
  const ud = player?.userData || {}
  return {
    uuid: p.uuid || p.xuid || ud.identity || player?.xuid || null,
    name: p.name || player?.username || ud.displayName || null
  }
}

function isAccountPlayAuthorized (account) {
  if (!account) return false
  if (!account.minecraft?.name) return false
  if (account.whitelisted === false) return false
  return true
}

function resolvePlayerAccess (player) {
  const profile = playerProfile(player)
  const account = findAccountByMinecraft(profile.uuid, profile.name)
  return {
    profile,
    account,
    authorized: isAccountPlayAuthorized(account)
  }
}

function hasAuthCache (player, profilesFolder) {
  const folder = path.resolve(profilesFolder || './auth_tokens')
  const name = String(player.profile?.name || '')
  const xuid = String(player.profile?.xuid || '')
  if (!name && !xuid) return false
  try {
    const files = fs.readdirSync(folder)
    return files.some(f => {
      const fl = f.toLowerCase()
      return (name && fl.includes(name.toLowerCase())) ||
        (xuid && xuid !== '0' && fl.includes(xuid))
    })
  } catch (e) {
    return false
  }
}

function profileReady (player) {
  return !!String(playerProfile(player).name || '').trim()
}

function sendLinkCodeDisconnect (player, result) {
  if (player._paradoxLinkDisconnectSent) return
  player._paradoxLinkDisconnectSent = true

  if (result.error === 'already_linked') {
    player.disconnect(
      '§1Paradox Network\n\n' +
      '§7This gamertag is already linked.\n' +
      '§7Sign in on the dashboard or use a different account.'
    )
    return
  }

  if (!result.ok) {
    console.error('[Access] createJoinLinkCode failed:', result.error, playerProfile(player))
    player.disconnect(
      '§1Paradox Network\n\n' +
      '§7Link code error — try joining again.\n' +
      '§7If this keeps happening, visit §fparadoxnetwork.online'
    )
    return
  }

  player.disconnect(
    '§1Paradox Network §8— §7Link Account\n\n' +
    `§7Hi §f${result.gamertag}§7!\n\n` +
    `§7Your link code: §f§l${result.code}\n\n` +
    '§7Enter this code at §fparadoxnetwork.online/dashboard\n' +
    '§7Then reconnect to play with modules.'
  )
}

/** Disconnect unlinked players with a code to enter on the website. */
function disconnectForJoinLink (player) {
  if (player._paradoxLinkDisconnectSent) return

  const attempt = () => {
    if (player._paradoxLinkDisconnectSent) return
    if (!profileReady(player)) return

    const prof = playerProfile(player)
    let result
    try {
      result = createJoinLinkCode(prof)
    } catch (e) {
      console.error('[Access] createJoinLinkCode threw:', e.message)
      result = { ok: false, error: 'store_error' }
    }
    sendLinkCodeDisconnect(player, result)
  }

  if (profileReady(player)) {
    attempt()
    return
  }

  const onceReady = () => {
    player.off('login', onceReady)
    player.off('join', onceReady)
    attempt()
  }
  player.once('login', onceReady)
  player.once('join', onceReady)
}

/** Armed link session for this gamertag — shown in void lobby title/chat. */
function getArmedLinkReminder (player) {
  const prof = playerProfile(player)
  const armed = findArmedLinkForGamertag(prof.name)
  if (!armed) return null
  const theme = require('./theme')
  const p = theme.prefix || ''
  return {
    code: armed.code,
    command: `/${p}link ${armed.code}`
  }
}

function ensureMicrosoftAuth (player, config) {
  if (config.get('destination.offline')) return Promise.resolve(true)

  const profilesFolder = path.resolve(config.get('profilesFolder') || path.join(__dirname, '..', 'auth_tokens'))
  if (hasAuthCache(player, profilesFolder)) return Promise.resolve(true)

  return new Promise((resolve) => {
    let settled = false
    const finish = (ok) => {
      if (settled) return
      settled = true
      resolve(ok)
    }

    try {
      const { Client } = require('bedrock-protocol')
      const { Titles } = require('prismarine-auth')
      const client = new Client({
        version: config.get('proxy.version'),
        host: config.get('destination.host'),
        port: config.get('destination.port'),
        offline: false,
        username: String(player.profile?.xuid || player.profile?.name || 'player'),
        profilesFolder,
        authTitle: Titles.MinecraftNintendoSwitch,
        deviceType: 'Nintendo',
        flow: 'live',
        autoInitPlayer: false,
        onMsaCode: (code) => {
          player.disconnect(
            '§1Paradox Network §8— §7Microsoft Sign-In\n\n' +
            '§7Visit §fmicrosoft.com/link\n' +
            `§7Enter code §f${code.user_code}\n` +
            '§7Sign in, then reconnect.'
          )
          try { client.close?.('auth') } catch (e) {}
          finish(false)
        }
      })

      client.on('session', () => {
        try { client.close?.('auth-ok') } catch (e) {}
        finish(true)
      })
      client.on('error', () => finish(false))
      client.connect().catch(() => finish(false))
    } catch (e) {
      finish(false)
    }
  })
}

module.exports = {
  playerProfile,
  isAccountPlayAuthorized,
  resolvePlayerAccess,
  hasAuthCache,
  getArmedLinkReminder,
  disconnectForJoinLink,
  ensureMicrosoftAuth
}