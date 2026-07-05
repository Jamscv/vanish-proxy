let msPoll = null
let msAuthId = null
let statusPoll = null

function setSteps (step) {
  const map = { select_server: 0, link_minecraft: 1, link_microsoft: 2, complete: 3 }
  const idx = map[step] ?? 1
  document.querySelectorAll('.step-item').forEach((el, i) => {
    el.classList.remove('active', 'done')
    if (i < idx) el.classList.add('done')
    if (i === idx) el.classList.add('active')
  })
}

function showPanel (id) {
  for (const p of ['panel-mc', 'panel-ms', 'panel-done', 'panel-error']) {
    const el = document.getElementById(p)
    if (el) el.classList.toggle('hidden', p !== id)
  }
}

function showError (msg) {
  const el = document.getElementById('panel-error-msg')
  if (el) el.textContent = msg
  showPanel('panel-error')
}

function startStatusPoll () {
  stopStatusPoll()
  statusPoll = setInterval(async () => {
    try {
      const { data } = await Site.api('/api/me')
      if (!data?.authenticated) return
      if (Site.resolveStep(data) !== 'link_minecraft') {
        stopStatusPoll()
        renderDashboard(data)
      }
    } catch (e) {}
  }, 2500)
}

function stopStatusPoll () {
  if (statusPoll) {
    clearInterval(statusPoll)
    statusPoll = null
  }
}

async function armLink () {
  const tag = document.getElementById('gamertag')?.value?.trim()
  const err = document.getElementById('arm-error')
  if (err) err.textContent = ''
  if (!tag) {
    if (err) err.textContent = 'Enter your Minecraft gamertag.'
    return
  }

  const btn = document.getElementById('btn-arm')
  if (!btn) return
  btn.disabled = true
  btn.textContent = 'Arming…'
  try {
    const { res, data } = await Site.api('/api/minecraft/arm', {
      method: 'POST',
      body: JSON.stringify({ gamertag: tag })
    })
    if (!res.ok) {
      if (err) err.textContent = data?.message || 'Could not arm link.'
      Site.toast(data?.message || 'Could not arm link.')
      return
    }
    document.getElementById('link-code').textContent = data.code
    document.getElementById('link-cmd').textContent = data.command
    document.getElementById('link-server').textContent = `${data.server.host}:${data.server.port}`
    document.getElementById('armed-box').classList.remove('hidden')
    startStatusPoll()
    Site.toast('Join the server — you will be disconnected with your code.')
  } catch (e) {
    if (err) err.textContent = 'Connection error.'
    Site.toast('Connection error.')
  } finally {
    btn.disabled = false
    btn.textContent = 'Arm link session'
  }
}

async function startMicrosoft () {
  const panel = document.getElementById('ms-flow')
  if (panel) panel.classList.remove('hidden')
  document.getElementById('ms-loading')?.classList.remove('hidden')
  document.getElementById('ms-code-panel')?.classList.add('hidden')
  document.getElementById('ms-error')?.classList.add('hidden')
  const msBtn = document.getElementById('btn-ms')
  if (msBtn) msBtn.disabled = true

  try {
    const { res, data } = await Site.api('/api/microsoft/start', { method: 'POST' })
    if (!res.ok) {
      Site.toast('Link Minecraft first.')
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
      const msBtn = document.getElementById('btn-ms')
      if (msBtn) msBtn.disabled = false
    }
  } catch (e) {}
}

function renderDashboard (user) {
  const step = Site.resolveStep(user)

  document.getElementById('user-name').textContent = Site.displayName(user)
  document.getElementById('server-name').textContent = user.server?.name || user.serverMode || '—'
  setSteps(step)

  const changeBtn = document.getElementById('btn-change-server')
  if (changeBtn) changeBtn.style.display = user.minecraft?.name ? 'none' : ''

  if (!user.serverMode) {
    location.href = '/servers'
    return
  }

  if (step === 'link_minecraft') {
    showPanel('panel-mc')
    if (user.linkArmed) {
      const gt = document.getElementById('gamertag')
      if (gt) gt.value = user.linkArmed.gamertag
      document.getElementById('link-code').textContent = user.linkArmed.code
      document.getElementById('link-cmd').textContent = `/?link ${user.linkArmed.code}`
      document.getElementById('link-server').textContent =
        `${user.server?.host || 'play.paradoxnetwork.online'}:${user.server?.port || 19132}`
      document.getElementById('armed-box')?.classList.remove('hidden')
      startStatusPoll()
    } else {
      stopStatusPoll()
      document.getElementById('armed-box')?.classList.add('hidden')
    }
    return
  }

  if (step === 'link_microsoft') {
    stopStatusPoll()
    showPanel('panel-ms')
    const mc = document.getElementById('mc-name')
    if (mc) mc.textContent = user.minecraft?.name || '—'
    const msBtn = document.getElementById('btn-ms')
    if (msBtn) msBtn.disabled = false
    return
  }

  if (step === 'complete') {
    stopStatusPoll()
    showPanel('panel-done')
    document.getElementById('done-mc').textContent = user.minecraft?.name || '—'
    document.getElementById('done-ms').textContent = user.microsoft?.displayName || '—'
    return
  }

  showPanel('panel-mc')
}

async function loadDashboard () {
  const user = await Site.requireAuth()
  if (!user) return
  try {
    renderDashboard(user)
  } catch (e) {
    showError('Dashboard failed to load. Try refreshing or signing in again.')
  }
}

async function changeServer () {
  if (!confirm('Change server? This clears your server selection.')) return
  try {
    const { res } = await Site.api('/api/server/clear', { method: 'POST' })
    if (res.ok) location.href = '/servers'
    else Site.toast('Cannot change server after Minecraft is linked.')
  } catch (e) {
    Site.toast('Connection error.')
  }
}

function bindDashboard () {
  document.getElementById('btn-arm')?.addEventListener('click', armLink)
  document.getElementById('btn-copy')?.addEventListener('click', () => {
    const cmd = document.getElementById('link-cmd')?.textContent
    if (cmd) Site.copyText(cmd)
  })
  document.getElementById('btn-ms')?.addEventListener('click', startMicrosoft)
  document.getElementById('btn-logout')?.addEventListener('click', async () => {
    stopStatusPoll()
    if (msPoll) clearInterval(msPoll)
    await Site.api('/api/auth/logout', { method: 'POST' })
    location.href = '/'
  })
  document.getElementById('btn-change-server')?.addEventListener('click', changeServer)
  document.getElementById('btn-retry')?.addEventListener('click', () => loadDashboard())
  document.getElementById('gamertag')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') armLink()
  })
}

window.addEventListener('beforeunload', () => {
  stopStatusPoll()
  if (msPoll) clearInterval(msPoll)
})

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => { bindDashboard(); loadDashboard() })
} else {
  bindDashboard()
  loadDashboard()
}