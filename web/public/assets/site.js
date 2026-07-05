const NAV = [
  { href: '/', label: 'Home', id: 'home' },
  { href: '/features', label: 'Features', id: 'features', hideSm: true },
  { href: '/connect', label: 'Connect', id: 'connect', hideSm: true, linkedOnly: true }
]

function consumeBoot () {
  if (!window.__PX_BOOT__) return null
  const boot = window.__PX_BOOT__
  delete window.__PX_BOOT__
  return { authenticated: true, ...boot }
}

function renderNav (activeId, mountId = 'nav-root') {
  const el = document.getElementById(mountId)
  if (!el) return

  const boot = window.__PX_BOOT__
  const linked = !!(boot?.minecraft?.name)

  const links = NAV
    .filter(n => !n.linkedOnly || linked)
    .map(n =>
      `<a class="nav-link${n.hideSm ? ' hide-sm' : ''}${n.id === activeId ? ' active' : ''}" href="${n.href}">${n.label}</a>`
    ).join('')

  el.innerHTML = `
    <header class="nav">
      <a class="brand" href="/">
        <span class="brand-mark">
          <img src="/assets/paradox.png" alt="" width="40" height="40">
        </span>
        <span class="brand-text">
          <span class="brand-name">Paradox</span>
          <span class="brand-tag">Network</span>
        </span>
      </a>
      <nav class="nav-links">
        ${links}
        <span class="nav-end" id="nav-auth"></span>
      </nav>
    </header>
  `
  refreshNavAuth()
}

async function api (path, opts = {}) {
  const headers = { ...(opts.headers || {}) }
  if (opts.body) headers['Content-Type'] = 'application/json'
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers,
    ...opts
  })
  let data = null
  const text = await res.text()
  if (text) {
    try { data = JSON.parse(text) } catch (e) { data = { raw: text } }
  }
  return { res, data }
}

async function refreshNavAuth () {
  const slot = document.getElementById('nav-auth')
  if (!slot) return

  const boot = window.__PX_BOOT__
  if (boot) {
    const name = boot.username || boot.email?.split('@')[0] || 'Account'
    const dest = boot.serverMode ? '/dashboard' : '/servers'
    slot.innerHTML = `<a class="btn btn-ghost btn-sm" href="${dest}">@${name}</a>`
    return
  }

  try {
    const { data } = await api('/api/me')
    if (data?.authenticated) {
      const name = data.username || data.email?.split('@')[0] || 'Account'
      const dest = data.serverMode ? '/dashboard' : '/servers'
      slot.innerHTML = `<a class="btn btn-ghost btn-sm" href="${dest}">@${name}</a>`
    } else {
      slot.innerHTML = `
        <a class="btn btn-ghost btn-sm" href="/login">Log in</a>
        <a class="btn btn-primary btn-sm" href="/register">Sign up</a>
      `
    }
  } catch (e) {
    slot.innerHTML = `<a class="btn btn-primary btn-sm" href="/login">Log in</a>`
  }
}

async function requireAuth (redirect) {
  const boot = consumeBoot()
  if (boot) return boot

  const next = redirect || `${location.pathname}${location.search}`
  try {
    const { res, data } = await api('/api/me')
    if (!data?.authenticated) {
      if (res.status === 401 || !data?.authenticated) {
        location.href = `/login?next=${encodeURIComponent(next)}`
        return null
      }
    }
    return data
  } catch (e) {
    toast('Could not reach server. Try refreshing.')
    return null
  }
}

function peekBoot () {
  if (!window.__PX_BOOT__) return null
  return { authenticated: true, ...window.__PX_BOOT__ }
}

function resolveStep (user) {
  if (!user) return 'select_server'
  if (user.step) return user.step
  if (!user.serverMode) return 'select_server'
  if (!user.minecraft?.name) return 'link_minecraft'
  if (!user.microsoft?.displayName) return 'link_microsoft'
  return 'complete'
}

function displayName (user) {
  return user?.username || user?.email?.split('@')[0] || 'Player'
}

function isLinked (user) {
  return !!(user?.minecraft?.name)
}

function getNextParam () {
  const p = new URLSearchParams(location.search).get('next')
  if (!p || !p.startsWith('/') || p.startsWith('//')) return null
  return p
}

function toast (msg) {
  let t = document.getElementById('toast')
  if (!t) {
    t = document.createElement('div')
    t.id = 'toast'
    t.className = 'toast'
    document.body.appendChild(t)
  }
  t.textContent = msg
  t.classList.add('show')
  clearTimeout(toast._timer)
  toast._timer = setTimeout(() => t.classList.remove('show'), 3200)
}

async function copyText (text) {
  try {
    await navigator.clipboard.writeText(text)
    toast('Copied to clipboard')
    return true
  } catch (e) {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    document.body.appendChild(ta)
    ta.select()
    try {
      document.execCommand('copy')
      toast('Copied to clipboard')
      return true
    } catch (e2) {
      toast('Could not copy')
      return false
    } finally {
      document.body.removeChild(ta)
    }
  }
}

function showConnectNav (show) {
  const link = document.querySelector('.nav-links a[href="/connect"]')
  if (link) link.style.display = show ? '' : 'none'
}

function initPage (pageId) {
  renderNav(pageId)
  const boot = window.__PX_BOOT__
  if (boot) showConnectNav(!!boot.minecraft?.name)
}

window.Site = {
  initPage, requireAuth, refreshNavAuth, toast, copyText, getNextParam,
  api, resolveStep, displayName, isLinked, peekBoot, consumeBoot, showConnectNav
}