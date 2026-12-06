let msPoll = null
let msAuthId = null

async function refreshLocalProxy () {
  try {
    const { res, data } = await Site.api('/api/proxy/link-status')
    if (!res.ok) throw new Error('unavailable')
    const address = location.hostname === 'localhost' || location.hostname === '127.0.0.1'
      ? data.localhost
      : data.lan.find(value => value.startsWith(location.hostname + ':')) || data.lan[0] || data.localhost
    for (const id of ['link-server', 'ready-server']) {
      const node = document.getElementById(id)
      if (node) node.textContent = address
    }
    const state = document.getElementById('link-proxy-state')
    if (state) state.textContent = data.state === 'Stopped' || data.state === 'Error'
      ? 'Start the Bedrock relay on the Proxy page before joining from Minecraft.'
      : data.state === 'Starting' ? 'The Bedrock relay is starting.' : 'The Bedrock relay is ready for your connection.'
    const lan = document.getElementById('link-proxy-lan')
    if (lan) lan.textContent = data.lan.length ? `Other devices on this network: ${data.lan.join(', ')}` : ''
  } catch {
    const state = document.getElementById('link-proxy-state')
    if (state) state.textContent = 'Could not check the local relay. Open the Proxy page and confirm it is listening.'
  }
}

function setSteps (step) {
  const map = { select_server: 0, link_minecraft: 1, link_microsoft: 1, complete: 2 }
  const idx = map[step] ?? 1
  document.querySelectorAll('.step-item').forEach((el, i) => {
    el.classList.remove('active', 'done')
    if (i < idx) el.classList.add('done')
    if (i === idx) el.classList.add('active')
  })
}

function showPanel (id) {
  document.getElementById('dash-loading')?.classList.add('hidden')
  for (const p of ['panel-mc', 'panel-ms', 'panel-done', 'panel-error']) {
    const el = document.getElementById(p)
    if (el) el.classList.toggle('hidden', p !== id)
  }
}

function showError (msg) {
  document.getElementById('dash-loading')?.classList.add('hidden')
  const el = document.getElementById('panel-error-msg')
  if (el) el.textContent = msg
  showPanel('panel-error')
}

async function redeemLink () {
  const code = document.getElementById('link-code-input')?.value?.trim().toUpperCase()
  const err = document.getElementById('redeem-error')
  if (err) err.textContent = ''
  if (!code || code.length < 4) {
    if (err) err.textContent = 'Enter the link code from the disconnect message.'
    return
  }

  const btn = document.getElementById('btn-redeem')
  if (!btn) return
  btn.disabled = true
  const prev = btn.textContent
  btn.textContent = 'Linking…'

  try {
    const { res, data } = await Site.api('/api/minecraft/redeem', {
      method: 'POST',
      body: JSON.stringify({ code })
    })
    if (!res.ok) {
      const msg = data?.message || `Could not link (${res.status}).`
      if (err) err.textContent = msg
      Site.toast(msg)
      return
    }
    Site.toast('Gamertag linked! Continue with Microsoft sign-in.')
    await loadDashboard()
  } catch (e) {
    if (err) err.textContent = 'Connection error.'
    Site.toast('Connection error — try signing in again.')
  } finally {
    btn.disabled = false
    btn.textContent = prev
  }
}

async function startMicrosoft () {
  document.getElementById('ms-flow')?.classList.remove('hidden')
  document.getElementById('ms-loading')?.classList.remove('hidden')
  document.getElementById('ms-code-panel')?.classList.add('hidden')
  document.getElementById('ms-error')?.classList.add('hidden')
  const msBtn = document.getElementById('btn-ms')
  if (msBtn) msBtn.disabled = true

  try {
    const { res, data } = await Site.api('/api/microsoft/start', { method: 'POST' })
    if (!res.ok) {
      Site.toast(res.status === 401 ? 'Session expired — log in again.' : 'Link Minecraft first.')
      if (msBtn) msBtn.disabled = false
      return
    }
    msAuthId = data.authId
    if (msPoll) clearInterval(msPoll)
    msPoll = setInterval(pollMicrosoft, 2000)
    pollMicrosoft()
  } catch (e) {
    Site.toast('Failed to start Microsoft link.')
    if (msBtn) msBtn.disabled = false
  }
}

async function pollMicrosoft () {
  if (!msAuthId) return
  try {
    const { data } = await Site.api(`/api/microsoft/status/${msAuthId}`)
    if (data?.deviceCode?.user_code) {
      document.getElementById('ms-loading')?.classList.add('hidden')
      document.getElementById('ms-code-panel')?.classList.remove('hidden')
      document.getElementById('ms-user-code').textContent = data.deviceCode.user_code
      const link = document.getElementById('ms-open-link')
      if (link) link.href = `https://microsoft.com/link?otc=${encodeURIComponent(data.deviceCode.user_code)}`
    }
    if (data?.status === 'complete') {
      clearInterval(msPoll)
      msPoll = null
      const { res: fin } = await Site.api(`/api/microsoft/complete/${msAuthId}`, { method: 'POST' })
      if (fin.ok) {
        Site.toast('Microsoft linked!')
        await loadDashboard()
      }
    }
    if (data?.status === 'error') {
      clearInterval(msPoll)
      msPoll = null
      const errEl = document.getElementById('ms-error')
      if (errEl) {
        errEl.classList.remove('hidden')
        errEl.textContent = data.error || 'Microsoft link failed.'
      }
      document.getElementById('btn-ms').disabled = false
    }
  } catch (e) {}
}

function renderDashboard (user) {
  if (!user) return showError('No account data.')

  const step = Site.resolveStep(user)
  const nameEl = document.getElementById('user-name')
  const serverEl = document.getElementById('server-name')
  if (nameEl) nameEl.textContent = Site.displayName(user)
  if (serverEl) serverEl.textContent = user.server?.name || user.serverMode || 'Not selected'
  setSteps(step)

  const changeBtn = document.getElementById('btn-change-server')
  if (changeBtn) changeBtn.style.display = user.minecraft?.name ? 'none' : ''

  if (!user.microsoft?.displayName) {
    Site.showConnectNav(true)
    showPanel('panel-ms')
    const msBtn = document.getElementById('btn-ms')
    if (msBtn) msBtn.disabled = false
    return
  }

  if (step === 'complete') {
    refreshLocalProxy()
    Site.showConnectNav(true)
    showPanel('panel-done')
    document.getElementById('done-mc').textContent = user.minecraft?.name || '—'
    document.getElementById('done-ms').textContent = user.microsoft?.displayName || '—'
    return
  }

  showPanel('panel-mc')
  Site.showConnectNav(false)
}

async function loadDashboard () {
  try {
    // Paint immediately from server-injected boot (first load only).
    const cached = Site.peekBoot()
    if (cached) renderDashboard(cached)

    const { res, data } = await Site.api('/api/me')
    if (!data?.authenticated) {
      if (res.status === 401) {
        location.href = `/login?next=${encodeURIComponent(location.pathname)}`
      }
      return
    }

    // __PX_BOOT__ is frozen at page load — always refresh after redeem / MS link.
    delete window.__PX_BOOT__
    window.__PX_BOOT__ = data
    renderDashboard(data)
    Site.showConnectNav(Site.isLinked(data))
    Site.refreshNavAuth()
  } catch (e) {
    showError('Dashboard failed to load.')
  }
}

async function changeServer () {
  if (!confirm('Change server? This clears your server selection.')) return
  try {
    const { res } = await Site.api('/api/server/clear', { method: 'POST' })
    if (res.ok) location.href = '/servers'
    else Site.toast(res.status === 401 ? 'Session expired — log in again.' : 'Cannot change server after Minecraft is linked.')
  } catch (e) {
    Site.toast('Connection error.')
  }
}

function bindDashboard () {
  document.getElementById('btn-redeem')?.addEventListener('click', (e) => { e.preventDefault(); redeemLink() })
  document.getElementById('btn-ms')?.addEventListener('click', (e) => { e.preventDefault(); startMicrosoft() })
  document.getElementById('btn-logout')?.addEventListener('click', async (e) => {
    e.preventDefault()
    if (msPoll) clearInterval(msPoll)
    await Site.api('/api/auth/logout', { method: 'POST' })
    location.href = '/'
  })
  document.getElementById('btn-change-server')?.addEventListener('click', (e) => { e.preventDefault(); changeServer() })
  document.getElementById('btn-retry')?.addEventListener('click', (e) => { e.preventDefault(); loadDashboard() })
  document.getElementById('link-code-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); redeemLink() }
  })
  document.getElementById('link-code-input')?.addEventListener('input', (e) => {
    e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
  })
}

window.addEventListener('beforeunload', () => {
  if (msPoll) clearInterval(msPoll)
})

bindDashboard()
loadDashboard()
