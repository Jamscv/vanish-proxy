let msPoll = null
let msAuthId = null
let statusPoll = null

function setSteps (step) {
  const map = { select_server: 0, link_minecraft: 1, link_microsoft: 2, complete: 3 }
  const idx = map[step] ?? 0
  document.querySelectorAll('.step-item').forEach((el, i) => {
    el.classList.remove('active', 'done')
    if (i < idx) el.classList.add('done')
    if (i === idx) el.classList.add('active')
  })
}

function showPanel (id) {
  for (const p of ['panel-mc', 'panel-ms', 'panel-done']) {
    document.getElementById(p)?.classList.toggle('hidden', p !== id)
  }
}

function startStatusPoll () {
  stopStatusPoll()
  statusPoll = setInterval(async () => {
    try {
      const res = await fetch('/api/me')
      const data = await res.json()
      if (!data.authenticated) return
      if (data.step !== 'link_minecraft') {
        stopStatusPoll()
        loadDashboard(data)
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
  err.textContent = ''
  if (!tag) { err.textContent = 'Enter your Minecraft gamertag.'; return }

  const btn = document.getElementById('btn-arm')
  btn.disabled = true
  try {
    const res = await fetch('/api/minecraft/arm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gamertag: tag })
    })
    const data = await res.json()
    if (!res.ok) {
      err.textContent = data.message || 'Could not arm link.'
      return
    }
    document.getElementById('link-code').textContent = data.code
    document.getElementById('link-cmd').textContent = data.command
    document.getElementById('link-server').textContent = `${data.server.host}:${data.server.port}`
    document.getElementById('armed-box').classList.remove('hidden')
    startStatusPoll()
    Site.toast('Join the server — you will be disconnected with your code.')
  } catch (e) {
    err.textContent = 'Connection error.'
  }
  btn.disabled = false
}

async function startMicrosoft () {
  const panel = document.getElementById('ms-flow')
  panel.classList.remove('hidden')
  document.getElementById('ms-loading').classList.remove('hidden')
  document.getElementById('ms-code-panel').classList.add('hidden')
  document.getElementById('ms-error').classList.add('hidden')
  document.getElementById('btn-ms').disabled = true

  try {
    const res = await fetch('/api/microsoft/start', { method: 'POST' })
    const data = await res.json()
    if (!res.ok) {
      Site.toast('Link Minecraft first.')
      document.getElementById('btn-ms').disabled = false
      return
    }
    msAuthId = data.authId
    if (msPoll) clearInterval(msPoll)
    msPoll = setInterval(pollMicrosoft, 2000)
    pollMicrosoft()
  } catch (e) {
    Site.toast('Failed to start Microsoft link.')
    document.getElementById('btn-ms').disabled = false
  }
}

async function pollMicrosoft () {
  if (!msAuthId) return
  try {
    const res = await fetch(`/api/microsoft/status/${msAuthId}`)
    const data = await res.json()

    if (data.deviceCode?.user_code) {
      document.getElementById('ms-loading').classList.add('hidden')
      document.getElementById('ms-code-panel').classList.remove('hidden')
      document.getElementById('ms-user-code').textContent = data.deviceCode.user_code
      document.getElementById('ms-open-link').href =
        `https://microsoft.com/link?otc=${encodeURIComponent(data.deviceCode.user_code)}`
    }

    if (data.status === 'complete') {
      clearInterval(msPoll)
      const fin = await fetch(`/api/microsoft/complete/${msAuthId}`, { method: 'POST' })
      if (fin.ok) {
        Site.toast('Microsoft linked!')
        loadDashboard()
      }
    }
    if (data.status === 'error') {
      clearInterval(msPoll)
      document.getElementById('ms-error').classList.remove('hidden')
      document.getElementById('ms-error').textContent = data.error || 'Microsoft link failed.'
      document.getElementById('btn-ms').disabled = false
    }
  } catch (e) {}
}

async function loadDashboard (cached) {
  const user = cached || await Site.requireAuth()
  if (!user) return

  if (!user.serverMode) {
    location.href = '/servers'
    return
  }

  document.getElementById('user-name').textContent = user.username
  document.getElementById('server-name').textContent = user.server?.name || user.serverMode
  setSteps(user.step)

  const changeBtn = document.getElementById('btn-change-server')
  if (changeBtn) {
    changeBtn.style.display = user.minecraft?.name ? 'none' : ''
  }

  if (user.step === 'link_minecraft') {
    showPanel('panel-mc')
    if (user.linkArmed) {
      document.getElementById('gamertag').value = user.linkArmed.gamertag
      document.getElementById('link-code').textContent = user.linkArmed.code
      document.getElementById('link-cmd').textContent = `/?link ${user.linkArmed.code}`
      document.getElementById('link-server').textContent =
        `${user.server?.host || 'play.paradoxnetwork.online'}:${user.server?.port || 19132}`
      document.getElementById('armed-box').classList.remove('hidden')
      startStatusPoll()
    } else {
      stopStatusPoll()
      document.getElementById('armed-box')?.classList.add('hidden')
    }
  } else if (user.step === 'link_microsoft') {
    stopStatusPoll()
    showPanel('panel-ms')
    document.getElementById('mc-name').textContent = user.minecraft?.name || '—'
    document.getElementById('btn-ms').disabled = false
  } else if (user.step === 'complete') {
    stopStatusPoll()
    showPanel('panel-done')
    document.getElementById('done-mc').textContent = user.minecraft?.name || '—'
    document.getElementById('done-ms').textContent = user.microsoft?.displayName || '—'
  }
}

async function changeServer () {
  if (!confirm('Change server? This clears your server selection. You can re-select Lifeboat.')) return
  try {
    const res = await fetch('/api/server/clear', { method: 'POST' })
    if (res.ok) location.href = '/servers'
    else Site.toast('Cannot change server after Minecraft is linked.')
  } catch (e) {
    Site.toast('Connection error.')
  }
}

document.getElementById('btn-arm')?.addEventListener('click', armLink)
document.getElementById('btn-copy')?.addEventListener('click', () => {
  const cmd = document.getElementById('link-cmd')?.textContent
  if (cmd) Site.copyText(cmd)
})
document.getElementById('btn-ms')?.addEventListener('click', startMicrosoft)
document.getElementById('btn-logout')?.addEventListener('click', async () => {
  stopStatusPoll()
  if (msPoll) clearInterval(msPoll)
  await fetch('/api/auth/logout', { method: 'POST' })
  location.href = '/'
})
document.getElementById('btn-change-server')?.addEventListener('click', changeServer)

window.addEventListener('beforeunload', () => {
  stopStatusPoll()
  if (msPoll) clearInterval(msPoll)
})

loadDashboard()