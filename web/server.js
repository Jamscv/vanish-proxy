'use strict'

const fs = require('fs')
const path = require('path')
const express = require('express')
const session = require('express-session')
const crypto = require('crypto')

const { Config } = require('../core/config')
const { ProxyManager } = require('../core/proxy-manager')
const {
  createWebAccount,
  authenticateWebUser,
  setServerMode,
  clearServerMode,
  redeemJoinCode,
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
const PUBLIC_DIR = path.join(__dirname, 'public')

const app = express()
const proxyManager = new ProxyManager(config.file)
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
    secure: webCfg.cookieSecure === true,
    sameSite: 'lax',
    maxAge: 14 * 24 * 60 * 60 * 1000
  }
}))

app.use('/assets', express.static(path.join(PUBLIC_DIR, 'assets'), {
  maxAge: '1h',
  setHeaders (res, filePath) {
    if (filePath.endsWith('.js')) res.setHeader('Cache-Control', 'no-cache')
  }
}))

function saveSession (req) {
  return new Promise((resolve, reject) => {
    req.session.save(err => err ? reject(err) : resolve())
  })
}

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

function requireLinkedPage (req, res, next) {
  if (!req.session?.userId) {
    return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl || '/connect')}`)
  }
  const state = getDashboardState(req.session.userId)
  if (!state?.minecraft?.name) return res.redirect('/dashboard')
  next()
}

function sendPage (res, file, boot = null) {
  const html = fs.readFileSync(path.join(PUBLIC_DIR, file), 'utf8')
  let out = html
  if (boot) {
    const safe = JSON.stringify(boot).replace(/</g, '\\u003c')
    out = html.replace('</head>', `<script>window.__PX_BOOT__=${safe}</script></head>`)
  }
  res.set('Cache-Control', 'no-store')
  res.type('html').send(out)
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'vanish-proxy-web', version: 2 })
})

app.get('/api/servers', (_req, res) => {
  res.json({ servers: Object.values(SERVERS) })
})

app.get('/api/proxy/link-status', requireAuth, (_req, res) => {
  const { state, settings, addresses } = proxyManager.snapshot()
  res.set('Cache-Control', 'no-store')
  res.json({ state, version: settings.version, localhost: addresses.localhost, lan: settings.lan ? addresses.lan : [] })
})

app.get('/api/modules', (_req, res) => {
  const { discoverModules } = require('../modules/loader')
  res.json({ modules: discoverModules(), active: false })
})

const relayControl = express.Router()
app.use('/api/proxy', relayControl)

relayControl.use((req, res, next) => {
  const control = app.get('localProxyControl')
  if (!control || req.ip !== '127.0.0.1' || req.get('host') !== new URL(control.origin).host) {
    return res.status(403).json({ error: 'local_control_only' })
  }
  if (req.method !== 'GET' && req.get('origin') !== control.origin) {
    return res.status(403).json({ error: 'invalid_origin' })
  }
  res.set('Cache-Control', 'no-store')
  next()
})

relayControl.post('/unlock', async (req, res) => {
  const { key } = req.body || {}
  const expected = app.get('localProxyControl').adminKey
  const digest = value => crypto.createHash('sha256').update(value).digest()
  if (typeof key !== 'string' || !crypto.timingSafeEqual(digest(key), digest(expected))) {
    return res.status(401).json({ error: 'invalid_control_key' })
  }
  req.session.proxyAdmin = true
  try {
    await saveSession(req)
    res.json({ ok: true })
  } catch {
    res.status(500).json({ error: 'session_write_failed' })
  }
})

relayControl.use((req, res, next) => {
  if (!req.session.proxyAdmin) return res.status(401).json({ error: 'control_locked' })
  next()
})

relayControl.get('/status', (req, res) => {
  const account = req.session.userId && getDashboardState(req.session.userId)
  res.json({ ...proxyManager.snapshot(), account: account?.microsoft?.displayName || null })
})

relayControl.get('/events', (_req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' })
  const send = () => res.write(`data: ${JSON.stringify(proxyManager.snapshot())}\n\n`)
  proxyManager.on('update', send)
  const heartbeat = setInterval(() => res.write(': keepalive\n\n'), 15000)
  res.on('close', () => {
    clearInterval(heartbeat)
    proxyManager.off('update', send)
  })
  send()
})

relayControl.post('/:action', async (req, res) => {
  const { action } = req.params
  if (!['start', 'stop', 'restart'].includes(action)) return res.sendStatus(404)
  try {
    await proxyManager.command(action, req.body)
    res.status(202).json(proxyManager.snapshot())
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : 'control_failed' })
  }
})

app.post('/api/auth/register', async (req, res) => {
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
  try {
    await saveSession(req)
    res.json({ ok: true, account: result.account })
  } catch (e) {
    res.status(500).json({ error: 'session_failed' })
  }
})

app.post('/api/auth/login', async (req, res) => {
  const { login, password } = req.body || {}
  const result = authenticateWebUser(login, password)
  if (!result.ok) return res.status(401).json({ error: 'invalid_credentials' })
  req.session.userId = result.account.id
  try {
    await saveSession(req)
    res.json({ ok: true, account: result.account })
  } catch (e) {
    res.status(500).json({ error: 'session_failed' })
  }
})

app.post('/api/auth/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }))
})

app.get('/api/me', (req, res) => {
  if (!req.session?.userId) return res.json({ authenticated: false })
  const state = getDashboardState(req.session.userId)
  if (!state) return res.json({ authenticated: false, error: 'account_not_found' })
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

app.post('/api/minecraft/redeem', requireAuth, (req, res) => {
  const code = req.body?.code
  const result = redeemJoinCode(req.session.userId, code)
  if (!result.ok) {
    const msgs = {
      no_server: 'Select a server first.',
      already_linked: 'Minecraft account already linked.',
      missing_code: 'Enter the link code from the disconnect message.',
      invalid_code: 'Invalid code — join the server again for a new one.',
      expired_code: 'Code expired — join the server again for a new one.',
      already_linked_other: 'That gamertag is already linked to another account.'
    }
    return res.status(400).json({ error: result.error, message: msgs[result.error] })
  }
  res.json(result)
})

app.post('/api/microsoft/start', requireAuth, (req, res) => {
  try {
    const authId = startMicrosoftLink(req.session.userId)
    res.json({ authId })
  } catch (e) {
    res.status(400).json({ error: e.message || 'microsoft_start_failed' })
  }
})

app.delete('/api/microsoft/account', requireAuth, (req, res) => {
  const { removeMicrosoftAccount } = require('../core/account-store')
  const result = removeMicrosoftAccount(req.session.userId)
  if (!result.ok) return res.status(400).json({ error: result.error })
  res.json({ ok: true })
})

app.get('/api/microsoft/status/:authId', requireAuth, (req, res) => {
  res.json(getMicrosoftLinkStatus(req.params.authId, req.session.userId))
})

app.post('/api/microsoft/complete/:authId', requireAuth, (req, res) => {
  const account = takeCompletedMicrosoftLink(req.params.authId, req.session.userId)
  if (!account) {
    const st = getMicrosoftLinkStatus(req.params.authId, req.session.userId)
    if (st.status === 'pending' || st.status === 'starting') {
      return res.status(202).json({ error: 'still_pending' })
    }
    return res.status(400).json({ error: st.error || 'not_complete' })
  }
  res.json({ ok: true, account })
})

app.get('/register', (_req, res) => sendPage(res, 'register.html'))
app.get('/login', (_req, res) => sendPage(res, 'login.html'))
app.get('/features', (_req, res) => sendPage(res, 'features.html'))

app.get('/servers', requireAuthPage, (req, res) => {
  const state = getDashboardState(req.session.userId)
  if (!state) return res.redirect('/login')
  sendPage(res, 'servers.html', state)
})

app.get('/dashboard', requireAuthPage, (req, res) => {
  const state = getDashboardState(req.session.userId)
  if (!state) return res.redirect('/login')
  sendPage(res, 'dashboard.html', state)
})

app.get('/connect', requireLinkedPage, (req, res) => {
  const state = getDashboardState(req.session.userId)
  sendPage(res, 'connect.html', state)
})

app.get('/', (_req, res) => sendPage(res, 'index.html'))
app.get('/proxy', (_req, res) => sendPage(res, 'proxy.html'))

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'not_found' })
  sendPage(res, 'index.html')
})

if (require.main === module && webCfg.enabled !== false) {
  app.listen(PORT, webCfg.host || '127.0.0.1', () => {
    console.log(`[Web] Vanish Proxy portal v2 on ${webCfg.host || '127.0.0.1'}:${PORT}`)
  })
}

module.exports = app
