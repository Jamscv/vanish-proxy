'use strict'

const path = require('path')
const express = require('express')
const session = require('express-session')
const crypto = require('crypto')

const { Config } = require('../core/config')
const {
  createWebAccount,
  authenticateWebUser,
  setServerMode,
  clearServerMode,
  armMinecraftLink,
  getDashboardState,
  SERVERS
} = require('../core/account-store')
const {
  startMicrosoftLink,
  getMicrosoftLinkStatus,
  takeCompletedMicrosoftLink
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
    secure: webCfg.cookieSecure === true || (webCfg.cookieSecure !== false && BASE_URL.startsWith('https')),
    sameSite: 'lax',
    maxAge: 14 * 24 * 60 * 60 * 1000
  }
}))

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }))

function requireAuth (req, res, next) {
  if (!req.session?.userId) return res.status(401).json({ error: 'not_authenticated' })
  next()
}

function requireAuthPage (req, res, next) {
  if (!req.session?.userId) {
    const nextUrl = encodeURIComponent(req.originalUrl || req.path)
    return res.redirect(`/login?next=${nextUrl}`)
  }
  next()
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'paradox-web', version: 2 })
})

app.get('/api/servers', (_req, res) => {
  res.json({ servers: Object.values(SERVERS) })
})

app.post('/api/auth/register', (req, res) => {
  const { username, email, password } = req.body || {}
  const result = createWebAccount({ username, email, password })
  if (!result.ok) {
    const msgs = {
      invalid_username: 'Username must be 3–24 characters (letters, numbers, underscore).',
      invalid_email: 'Enter a valid email address.',
      weak_password: 'Password must be at least 8 characters.',
      username_taken: 'That username is already taken.',
      email_taken: 'That email is already registered.'
    }
    return res.status(400).json({ error: result.error, message: msgs[result.error] })
  }
  req.session.userId = result.account.id
  res.json({ ok: true, account: result.account })
})

app.post('/api/auth/login', (req, res) => {
  const { login, password } = req.body || {}
  const result = authenticateWebUser(login, password)
  if (!result.ok) return res.status(401).json({ error: 'invalid_credentials' })
  req.session.userId = result.account.id
  res.json({ ok: true, account: result.account })
})

app.post('/api/auth/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }))
})

app.get('/api/me', (req, res) => {
  if (!req.session?.userId) return res.json({ authenticated: false })
  const state = getDashboardState(req.session.userId)
  if (!state) {
    req.session.destroy(() => {})
    return res.json({ authenticated: false })
  }
  res.json({ authenticated: true, ...state })
})

app.post('/api/server/select', requireAuth, (req, res) => {
  const mode = (req.body?.mode || '').toLowerCase()
  const result = setServerMode(req.session.userId, mode)
  if (!result.ok) return res.status(400).json({ error: result.error })
  res.json(result)
})

app.post('/api/server/clear', requireAuth, (req, res) => {
  const result = clearServerMode(req.session.userId)
  if (!result.ok) return res.status(400).json({ error: result.error })
  res.json(result)
})

app.post('/api/minecraft/arm', requireAuth, (req, res) => {
  const gamertag = req.body?.gamertag
  const result = armMinecraftLink(req.session.userId, gamertag)
  if (!result.ok) {
    const msgs = {
      no_server: 'Select a server first.',
      already_linked: 'Minecraft account already linked.',
      invalid_gamertag: 'Enter your Minecraft gamertag.'
    }
    return res.status(400).json({ error: result.error, message: msgs[result.error] })
  }
  res.json(result)
})

app.post('/api/microsoft/start', requireAuth, (req, res) => {
  const state = getDashboardState(req.session.userId)
  if (!state || state.step !== 'link_microsoft') {
    return res.status(400).json({ error: 'minecraft_required' })
  }
  const authId = startMicrosoftLink(req.session.userId)
  res.json({ authId })
})

app.get('/api/microsoft/status/:authId', requireAuth, (req, res) => {
  res.json(getMicrosoftLinkStatus(req.params.authId))
})

app.post('/api/microsoft/complete/:authId', requireAuth, (req, res) => {
  const account = takeCompletedMicrosoftLink(req.params.authId)
  if (!account) {
    const st = getMicrosoftLinkStatus(req.params.authId)
    if (st.status === 'pending' || st.status === 'starting') {
      return res.status(202).json({ error: 'still_pending' })
    }
    return res.status(400).json({ error: st.error || 'not_complete' })
  }
  res.json({ ok: true, account })
})

const HTML_PAGES = {
  '/register': { file: 'register.html' },
  '/login': { file: 'login.html' },
  '/servers': { file: 'servers.html', auth: true },
  '/dashboard': { file: 'dashboard.html', auth: true },
  '/features': { file: 'features.html' },
  '/connect': { file: 'connect.html' }
}

for (const [route, cfg] of Object.entries(HTML_PAGES)) {
  const handlers = []
  if (cfg.auth) handlers.push(requireAuthPage)
  handlers.push((_req, res) => {
    res.sendFile(path.join(__dirname, 'public', cfg.file))
  })
  app.get(route, ...handlers)
}

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'not_found' })
  res.sendFile(path.join(__dirname, 'public', 'index.html'))
})

if (webCfg.enabled !== false) {
  app.listen(PORT, webCfg.host || '127.0.0.1', () => {
    console.log(`[Web] Paradox portal v2 on ${webCfg.host || '127.0.0.1'}:${PORT}`)
  })
}

module.exports = app