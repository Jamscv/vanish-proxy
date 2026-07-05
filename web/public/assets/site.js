const NAV_PAGES = [
  { href: '/', label: 'Home', id: 'home' },
  { href: '/features', label: 'Features', id: 'features' },
  { href: '/connect', label: 'Connect', id: 'connect' },
  { href: '/link-account', label: 'Link Account', id: 'link-account' }
]

function renderNav (activeId) {
  const mount = document.getElementById('site-nav')
  if (!mount) return

  const links = NAV_PAGES.map(p =>
    `<a class="nav-link${p.id === activeId ? ' active' : ''}" href="${p.href}">${p.label}</a>`
  ).join('')

  mount.innerHTML = `
    <nav class="site-nav">
      <a class="brand" href="/">
        <img class="brand-logo" src="/assets/paradox.png" alt="Paradox Network" width="44" height="44">
        <span class="brand-name">Paradox Network</span>
      </a>
      <div class="nav-links">
        ${links}
        <span class="nav-actions" id="nav-auth-slot">
          <a class="btn btn-primary btn-sm nav-cta" href="/login">Sign in</a>
        </span>
      </div>
    </nav>
  `

  refreshAuthNav()
}

async function refreshAuthNav () {
  const slot = document.getElementById('nav-auth-slot')
  if (!slot) return
  try {
    const res = await fetch('/api/me')
    const data = await res.json()
    if (data.authenticated) {
      slot.innerHTML = `
        <a class="btn btn-ghost btn-sm" href="/dashboard">${data.account.displayName}</a>
      `
    }
  } catch (e) { /* offline */ }
}

function initReveals () {
  const els = document.querySelectorAll('.reveal')
  if (!els.length) return

  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible')
        io.unobserve(entry.target)
      }
    }
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' })

  els.forEach((el, i) => {
    el.style.transitionDelay = `${Math.min(i * 0.08, 0.48)}s`
    io.observe(el)
  })
}

function showToast (msg) {
  let el = document.getElementById('toast')
  if (!el) {
    el = document.createElement('div')
    el.id = 'toast'
    el.className = 'toast'
    document.body.appendChild(el)
  }
  el.textContent = msg
  el.classList.add('show')
  setTimeout(() => el.classList.remove('show'), 3200)
}

function initSite (pageId) {
  renderNav(pageId)
  initReveals()
  document.body.classList.add('page-enter')
}

window.ParadoxSite = { initSite, showToast, refreshAuthNav }