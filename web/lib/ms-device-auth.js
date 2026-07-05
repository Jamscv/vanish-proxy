'use strict'

const crypto = require('crypto')
const fs = require('fs')
const { Authflow, Titles } = require('prismarine-auth')
const { getAccount, getPublicAccount, linkMicrosoftToAccount } = require('../../core/account-store')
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
    if (now - entry.startedAt > TTL_MS) pending.delete(id)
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
  if (!account?.minecraft?.name) {
    throw new Error('minecraft_required')
  }

  const { gamertag, primary } = accountAuthKeys(account)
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

  if (hasLiveToken(primary, authDir) || (gamertag && hasLiveToken(gamertag, authDir))) {
    if (!account.microsoft?.displayName) {
      linkMicrosoftToAccount(accountId, {
        xuid: account.minecraft.uuid,
        displayName: gamertag,
        mcUuid: account.minecraft.uuid
      })
    }
    entry.status = 'complete'
    entry.account = getPublicAccount(accountId)
    return authId
  }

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

      if (gamertag && gamertag !== primary) {
        mirrorAuthCache(primary, gamertag, authDir)
      }

      let msProfile = {
        xuid: account.minecraft.uuid,
        displayName: gamertag,
        mcUuid: account.minecraft.uuid
      }

      try {
        const keypair = crypto.generateKeyPairSync('ec', { namedCurve: 'secp384r1' }).toString('base64')
        const { chain } = await flow.getMinecraftBedrockToken(keypair)
        const jwt = chain[1]
        const payload = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64').toString())
        const extra = payload.extraData || {}
        msProfile = {
          xuid: extra.XUID || account.minecraft.uuid,
          displayName: extra.displayName || gamertag,
          mcUuid: extra.identity || account.minecraft.uuid
        }
      } catch (e) {
        /* live token is enough for proxy — profile fields are optional */
      }

      const result = linkMicrosoftToAccount(accountId, msProfile)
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