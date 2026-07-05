'use strict'

const crypto = require('crypto')
const path = require('path')
const { Authflow, Titles } = require('prismarine-auth')
const { upsertWebAccount, DATA_DIR } = require('../../core/account-store')

const CACHE_DIR = path.join(DATA_DIR, 'web-auth-cache')
const pending = new Map()
const TTL_MS = 20 * 60 * 1000

function prune () {
  const now = Date.now()
  for (const [id, entry] of pending) {
    if (now - entry.startedAt > TTL_MS) pending.delete(id)
  }
}

function startDeviceAuth () {
  prune()
  const authId = crypto.randomBytes(12).toString('hex')
  const entry = {
    authId,
    status: 'starting',
    deviceCode: null,
    accountId: null,
    error: null,
    startedAt: Date.now()
  }
  pending.set(authId, entry)

  const flow = new Authflow(`web-${authId}`, CACHE_DIR, {
    authTitle: Titles.MinecraftNintendoSwitch,
    deviceType: 'Nintendo',
    flow: 'live'
  }, (resp) => {
    entry.deviceCode = {
      user_code: resp.user_code,
      verification_uri: resp.verification_uri || 'https://microsoft.com/link',
      message: resp.message,
      expires_in: resp.expires_in || 900
    }
    entry.status = 'pending'
  })

  ;(async () => {
    try {
      const keypair = crypto.generateKeyPairSync('ec', { namedCurve: 'secp384r1' }).toString('base64')
      const { chain } = await flow.getMinecraftBedrockToken(keypair)
      const jwt = chain[1]
      const payload = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64').toString())
      const extra = payload.extraData || {}

      const account = upsertWebAccount({
        id: String(extra.XUID || extra.identity || authId),
        displayName: extra.displayName || 'Player',
        email: null,
        xuid: extra.XUID ? String(extra.XUID) : null,
        mcUuid: extra.identity || null
      })

      entry.accountId = account.id
      entry.status = 'complete'
    } catch (e) {
      entry.status = 'error'
      entry.error = e.message || 'auth_failed'
    }
  })()

  return authId
}

function getDeviceAuthStatus (authId) {
  prune()
  const entry = pending.get(authId)
  if (!entry) return { status: 'missing' }
  return {
    status: entry.status,
    deviceCode: entry.deviceCode,
    accountId: entry.accountId,
    error: entry.error
  }
}

function takeCompletedAuth (authId) {
  const entry = pending.get(authId)
  if (!entry || entry.status !== 'complete' || !entry.accountId) return null
  pending.delete(authId)
  return entry.accountId
}

module.exports = {
  startDeviceAuth,
  getDeviceAuthStatus,
  takeCompletedAuth
}