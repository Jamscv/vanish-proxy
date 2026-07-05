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

async function boot () {
  const params = new URLSearchParams(location.search)
  const err = params.get('error')
  if (err) {
    const msgs = {
      login_failed: 'Microsoft login failed. Try again.',
      callback_failed: 'Sign-in callback failed.',
      bad_state: 'Session expired — try signing in again.'
    }
    showToast(msgs[err] || 'Something went wrong.')
    history.replaceState({}, '', '/')
  }

  try {
    const res = await fetch('/api/me')
    const data = await res.json()
    if (data.authenticated) {
      const nav = document.getElementById('nav-actions')
      if (nav) {
        nav.innerHTML = `
          <a class="btn btn-ghost" href="/dashboard">Dashboard</a>
          <a class="btn btn-primary" href="/dashboard">${data.account.displayName}</a>
        `
      }
    }
  } catch (e) { /* offline */ }
}

boot()