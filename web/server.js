'use strict'

const path = require('path')
const express = require('express')
const session = require('express-session')
const crypto = require('crypto')

const { Config } = require('../core/config')
const {
  getAccount,
  createLinkCode,
  CODE_TTL_MS
} = require('../core/account-store')
const {
  startDeviceAuth,
  getDeviceAuthStatus,
  takeCompletedAuth
} = require('./lib/ms-device-auth')

const config = new Config(path.join(__dirname, '..', 'config.json'))
const webCfg = config.get('web') || {}

const PORT = webCfg.port || 3000
const BASE_URL = (webCfg.baseUrl || `http://localhost:${PORT}`).replace(/\/$/, '')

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
  res.json({ ok: true, service: 'paradox-web', auth: 'microsoft-device-code' })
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
      xuid: account.xuid || null,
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

app.post('/auth/device/start', (_req, res) => {
  const authId = startDeviceAuth()
  res.json({ authId })
})

app.get('/auth/device/status/:authId', (req, res) => {
  const status = getDeviceAuthStatus(req.params.authId)
  res.json(status)
})

app.post('/auth/device/complete/:authId', (req, res) => {
  const accountId = takeCompletedAuth(req.params.authId)
  if (!accountId) {
    const status = getDeviceAuthStatus(req.params.authId)
    if (status.status === 'pending' || status.status === 'starting') {
      return res.status(202).json({ error: 'still_pending' })
    }
    return res.status(400).json({ error: status.error || 'not_complete' })
  }
  req.session.accountId = accountId
  const account = getAccount(accountId)
  res.json({ ok: true, account })
})

app.post('/auth/logout', (req, res) => {
  req.session.destroy(() => {
    res.json({ ok: true })
  })
})

const HTML_PAGES = {
  '/features': 'features.html',
  '/connect': 'connect.html',
  '/link-account': 'link-account.html',
  '/login': 'login.html',
  '/dashboard': 'dashboard.html'
}

for (const [route, file] of Object.entries(HTML_PAGES)) {
  app.get(route, (_req, res) => {
    res.sendFile(path.join(__dirname, 'public', file))
  })
}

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
    console.log('[Web] Microsoft login: device code (microsoft.com/link) — no Azure required')
  })
}

module.exports = app