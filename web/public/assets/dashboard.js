function showToast (msg) {
  const el = document.getElementById('toast')
  if (!el) return
  el.textContent = msg
  el.classList.add('show')
  setTimeout(() => el.classList.remove('show'), 3200)
}

function initials (name) {
  return String(name || '?').trim().split(/\s+/).map(s => s[0]).join('').slice(0, 2).toUpperCase()
}

function formatExpiry (ts) {
  const left = Math.max(0, ts - Date.now())
  const m = Math.floor(left / 60000)
  const s = Math.floor((left % 60000) / 1000)
  return `Expires in ${m}m ${s}s`
}

let expiryTimer = null

function renderLink (account) {
  const mc = account.minecraft
  const statusText = document.getElementById('link-status-text')
  const badge = document.getElementById('link-badge')
  const panel = document.getElementById('link-panel')

  if (mc?.name) {
    statusText.textContent = `Linked as ${mc.name}`
    badge.textContent = 'Linked'
    badge.className = 'badge badge-ok'
    panel.classList.add('hidden')
  } else {
    statusText.textContent = 'Generate a code and run .link in-game'
    badge.textContent = 'Unlinked'
    badge.className = 'badge badge-warn'
    panel.classList.remove('hidden')
  }
}

async function loadCode () {
  const res = await fetch('/api/link-code', { method: 'POST' })
  if (!res.ok) throw new Error('code_failed')
  const data = await res.json()
  document.getElementById('link-code').textContent = data.code
  document.getElementById('link-command').textContent = data.command
  const expiryEl = document.getElementById('code-expiry')
  if (expiryTimer) clearInterval(expiryTimer)
  expiryTimer = setInterval(() => {
    expiryEl.textContent = formatExpiry(data.expiresAt)
    if (data.expiresAt <= Date.now()) clearInterval(expiryTimer)
  }, 1000)
  expiryEl.textContent = formatExpiry(data.expiresAt)
  return data
}

async function boot () {
  const gate = document.getElementById('gate')
  const dash = document.getElementById('dash')

  try {
    const res = await fetch('/api/me')
    const data = await res.json()
    if (!data.authenticated) {
      gate.classList.remove('hidden')
      dash.classList.add('hidden')
      return
    }

    gate.classList.add('hidden')
    dash.classList.remove('hidden')

    const acc = data.account
    document.getElementById('display-name').textContent = acc.displayName
    document.getElementById('email').textContent = acc.email || 'Microsoft account'
    document.getElementById('avatar').textContent = initials(acc.displayName)
    renderLink(acc)

    if (!acc.minecraft?.name) {
      await loadCode()
    }
  } catch (e) {
    showToast('Could not load dashboard.')
  }

  document.getElementById('btn-logout')?.addEventListener('click', async () => {
    await fetch('/auth/logout', { method: 'POST' })
    location.href = '/'
  })

  document.getElementById('btn-copy')?.addEventListener('click', () => {
    const cmd = document.getElementById('link-command').textContent
    navigator.clipboard.writeText(cmd).then(() => showToast('Copied to clipboard'))
  })

  document.getElementById('btn-refresh')?.addEventListener('click', async () => {
    try {
      await loadCode()
      showToast('New code generated')
    } catch (e) {
      showToast('Failed to generate code')
    }
  })
}

boot()