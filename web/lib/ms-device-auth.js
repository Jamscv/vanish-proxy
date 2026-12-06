'use strict'

const crypto = require('crypto')
const fs = require('fs')
const { Authflow, Titles } = require('prismarine-auth')
const { getAccount, linkMicrosoftToAccount } = require('../../core/account-store')
const {
  getAuthDir,
  hasLiveToken,
  mirrorAuthCache
} = require('../../core/ms-auth-cache')

const pending = new Map()
const TTL_MS = 20 * 60 * 1000

function prune () {
  const now = Date.now()
  for (const [id, entry] of pending) {
    if (now - entry.startedAt > TTL_MS) {
      entry.status = 'error'
      entry.error = 'auth_expired'
      pending.delete(id)
    }
  }
}

function accountAuthKeys (account) {
  const gamertag = String(account?.minecraft?.name || '').trim()
  const xuid = String(account?.minecraft?.uuid || '').trim()
  const primary = (xuid && xuid !== '0') ? xuid : gamertag
  return { gamertag, xuid, primary }
}

function startMicrosoftLink (accountId) {
  prune()

  const account = getAccount(accountId)
  if (!account) throw new Error('account_not_found')

  const { gamertag } = accountAuthKeys(account)
  // Isolate the interactive device flow; mirror the verified cache to the XUID after auth.
  const primary = `vanish-${crypto.randomBytes(16).toString('hex')}`
  const authDir = getAuthDir()
  try { fs.mkdirSync(authDir, { recursive: true }) } catch (e) {}

  const authId = crypto.randomBytes(12).toString('hex')
  const entry = {
    authId,
    accountId,
    gamertag,
    authKey: primary,
    status: 'starting',
    deviceCode: null,
    error: null,
    startedAt: Date.now()
  }
  pending.set(authId, entry)

  const flow = new Authflow(primary, authDir, {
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
      await flow.getXboxToken()

      if (!hasLiveToken(primary, authDir)) {
        entry.status = 'error'
        entry.error = 'auth_not_cached'
        return
      }

      const keypair = crypto.generateKeyPairSync('ec', { namedCurve: 'secp384r1' })
      const publicKey = keypair.publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
      const { chain } = await flow.getMinecraftBedrockToken(publicKey)
      const jwt = chain[1]
      if (!jwt) throw new Error('bedrock_profile_missing')
      const payload = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString())
      const extra = payload.extraData || {}
      const msProfile = {
        xuid: String(extra.XUID || ''),
        displayName: String(extra.displayName || ''),
        mcUuid: extra.identity || null
      }
      if (!msProfile.xuid || !msProfile.displayName) {
        throw new Error('microsoft_profile_mismatch')
      }
      mirrorAuthCache(primary, msProfile.xuid, authDir)

      const result = linkMicrosoftToAccount(accountId, { ...msProfile, name: msProfile.displayName })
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

function getMicrosoftLinkStatus (authId, accountId) {
  prune()
  const entry = pending.get(authId)
  if (!entry || entry.accountId !== accountId) return { status: 'missing' }
  return {
    status: entry.status,
    deviceCode: entry.deviceCode,
    account: entry.account || null,
    error: entry.error
  }
}

function takeCompletedMicrosoftLink (authId, accountId) {
  const entry = pending.get(authId)
  if (!entry || entry.accountId !== accountId || entry.status !== 'complete') return null
  pending.delete(authId)
  return entry.account
}

module.exports = {
  startMicrosoftLink,
  getMicrosoftLinkStatus,
  takeCompletedMicrosoftLink
}
