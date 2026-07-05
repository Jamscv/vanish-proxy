const NAV = [
  { href: '/', label: 'Home', id: 'home', hideSm: false },
  { href: '/features', label: 'Features', id: 'features', hideSm: true },
  { href: '/connect', label: 'Connect', id: 'connect', hideSm: true }
]

function renderNav (activeId, mountId = 'nav-root') {
  const el = document.getElementById(mountId)
  if (!el) return

  const links = NAV.map(n =>
    `<a class="nav-link${n.hideSm ? ' hide-sm' : ''}${n.id === activeId ? ' active' : ''}" href="${n.href}">${n.label}</a>`
  ).join('')

  el.innerHTML = `
    <header class="nav">
      <a class="brand" href="/">
        <img src="/assets/paradox.png" alt="" width="38" height="38">
        <span>Paradox Network</span>
      </a>
      <div class="nav-links">
        ${links}
        <span class="nav-end" id="nav-auth"></span>
      </div>
    </header>
  `
  refreshNavAuth()
}

async function refreshNavAuth () {
  const slot = document.getElementById('nav-auth')
  if (!slot) return
  try {
    const res = await fetch('/api/me')
    const data = await res.json()
    if (data.authenticated) {
      const dest = data.serverMode ? '/dashboard' : '/servers'
      slot.innerHTML = `
        <a class="btn btn-ghost btn-sm" href="${dest}">@${data.username}</a>
      `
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
  const next = redirect || `${location.pathname}${location.search}`
  const res = await fetch('/api/me')
  const data = await res.json()
  if (!data.authenticated) {
    location.href = `/login?next=${encodeURIComponent(next)}`
    return null
  }
  return data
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
    toast('Could not copy')
    return false
  }
}

function initPage (pageId) {
  renderNav(pageId)
}

window.Site = { initPage, requireAuth, refreshNavAuth, toast, copyText, getNextParam }