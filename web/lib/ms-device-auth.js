'use strict'

const crypto = require('crypto')
const path = require('path')
const { Authflow, Titles } = require('prismarine-auth')
const { linkMicrosoftToAccount, DATA_DIR } = require('../../core/account-store')

const CACHE_DIR = path.join(DATA_DIR, 'web-auth-cache')
const pending = new Map()
const TTL_MS = 20 * 60 * 1000

function prune () {
  const now = Date.now()
  for (const [id, entry] of pending) {
    if (now - entry.startedAt > TTL_MS) pending.delete(id)
  }
}

function startMicrosoftLink (accountId) {
  prune()
  const authId = crypto.randomBytes(12).toString('hex')
  const entry = {
    authId,
    accountId,
    status: 'starting',
    deviceCode: null,
    error: null,
    startedAt: Date.now()
  }
  pending.set(authId, entry)

  const flow = new Authflow(`web-ms-${authId}`, CACHE_DIR, {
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

      const result = linkMicrosoftToAccount(accountId, {
        xuid: extra.XUID,
        displayName: extra.displayName || 'Player',
        mcUuid: extra.identity || null
      })

      if (!result.ok) {
        entry.status = 'error'
        entry.error = result.error
        return
      }

      entry.status = 'complete'
      entry.account = result.account
    } catch (e) {
      entry.status = 'error'
      entry.error = e.message || 'auth_failed'
    }
  })()

  return authId
}

function getMicrosoftLinkStatus (authId) {
  prune()
  const entry = pending.get(authId)
  if (!entry) return { status: 'missing' }
  return {
    status: entry.status,
    deviceCode: entry.deviceCode,
    account: entry.account || null,
    error: entry.error
  }
}

function takeCompletedMicrosoftLink (authId) {
  const entry = pending.get(authId)
  if (!entry || entry.status !== 'complete') return null
  pending.delete(authId)
  return entry.account
}

module.exports = {
  startMicrosoftLink,
  getMicrosoftLinkStatus,
  takeCompletedMicrosoftLink
}