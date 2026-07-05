'use strict'

const path = require('path')
const express = require('express')
const session = require('express-session')
const crypto = require('crypto')
const msal = require('@azure/msal-node')

const { Config } = require('../core/config')
const {
  upsertWebAccount,
  getAccount,
  createLinkCode,
  CODE_TTL_MS
} = require('../core/account-store')

const config = new Config(path.join(__dirname, '..', 'config.json'))
const webCfg = config.get('web') || {}
const azure = webCfg.azure || {}

const PORT = webCfg.port || 3000
const BASE_URL = (webCfg.baseUrl || `http://localhost:${PORT}`).replace(/\/$/, '')
const REDIRECT_URI = `${BASE_URL}/auth/callback`

if (!azure.clientId || !azure.clientSecret) {
  console.warn('[Web] web.azure.clientId / clientSecret missing in config.json — Microsoft login disabled until configured.')
}

const msalConfig = {
  auth: {
    clientId: azure.clientId || 'unset',
    authority: `https://login.microsoftonline.com/${azure.tenantId || 'common'}`,
    clientSecret: azure.clientSecret || 'unset'
  }
}

const msalClient = new msal.ConfidentialClientApplication(msalConfig)
const authScopes = ['openid', 'profile', 'email', 'offline_access']

const app = express()
app.set('trust proxy', 1)
app.use(express.json())

const sessionSecret = webCfg.sessionSecret || crypto.randomBytes(32).toString('hex')
app.use(session({
  name: 'paradox.sid',
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: BASE_URL.startsWith('https'),
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000
  }
}))

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }))

function requireAuth (req, res, next) {
  if (!req.session?.accountId) {
    return res.status(401).json({ error: 'not_authenticated' })
  }
  next()
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'paradox-web' })
})

app.get('/api/me', (req, res) => {
  if (!req.session?.accountId) {
    return res.json({ authenticated: false })
  }
  const account = getAccount(req.session.accountId)
  if (!account) {
    req.session.destroy(() => {})
    return res.json({ authenticated: false })
  }
  res.json({
    authenticated: true,
    account: {
      id: account.id,
      displayName: account.displayName,
      email: account.email,
      minecraft: account.minecraft
    }
  })
})

app.post('/api/link-code', requireAuth, (req, res) => {
  const { code, expiresAt } = createLinkCode(req.session.accountId)
  res.json({
    code,
    expiresAt,
    ttlMs: CODE_TTL_MS,
    command: `.link ${code}`
  })
})

app.get('/auth/login', async (req, res) => {
  if (!azure.clientId || !azure.clientSecret) {
    return res.status(503).send('Microsoft login is not configured yet.')
  }
  try {
    const state = crypto.randomBytes(16).toString('hex')
    req.session.oauthState = state
    const url = await msalClient.getAuthCodeUrl({
      scopes: authScopes,
      redirectUri: REDIRECT_URI,
      state,
      prompt: 'select_account'
    })
    res.redirect(url)
  } catch (e) {
    console.error('[Web] login error:', e.message)
    res.redirect('/?error=login_failed')
  }
})

app.get('/auth/callback', async (req, res) => {
  try {
    if (!req.query.code) return res.redirect('/?error=no_code')
    if (req.query.state !== req.session.oauthState) return res.redirect('/?error=bad_state')

    const result = await msalClient.acquireTokenByCode({
      code: req.query.code,
      scopes: authScopes,
      redirectUri: REDIRECT_URI
    })

    const claims = result.idTokenClaims || {}
    const account = upsertWebAccount({
      id: claims.oid || claims.sub || result.account?.homeAccountId,
      displayName: claims.name || result.account?.name || 'Player',
      email: claims.preferred_username || claims.email || null
    })

    if (!account) return res.redirect('/?error=account_save_failed')

    req.session.accountId = account.id
    delete req.session.oauthState
    res.redirect('/dashboard')
  } catch (e) {
    console.error('[Web] callback error:', e.message)
    res.redirect('/?error=callback_failed')
  }
})

app.post('/auth/logout', (req, res) => {
  req.session.destroy(() => {
    res.json({ ok: true })
  })
})

app.get('/dashboard', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'dashboard.html'))
})

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/auth/')) {
    return res.status(404).json({ error: 'not_found' })
  }
  res.sendFile(path.join(__dirname, 'public', 'index.html'))
})

if (webCfg.enabled !== false) {
  app.listen(PORT, webCfg.host || '127.0.0.1', () => {
    console.log(`[Web] Paradox portal listening on ${webCfg.host || '127.0.0.1'}:${PORT}`)
    console.log(`[Web] Public URL: ${BASE_URL}`)
  })
}

module.exports = app