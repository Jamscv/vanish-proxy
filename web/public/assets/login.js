let pollTimer = null
let authId = null

function show (id) {
  for (const el of ['loading', 'code-panel', 'error-panel']) {
    document.getElementById(el)?.classList.toggle('hidden', el !== id)
  }
}

function fail (msg) {
  if (pollTimer) clearInterval(pollTimer)
  show('error-panel')
  document.getElementById('error-text').textContent = msg
}

async function pollStatus () {
  if (!authId) return
  try {
    const res = await fetch(`/auth/device/status/${authId}`)
    const data = await res.json()

    if (data.deviceCode?.user_code) {
      const code = data.deviceCode.user_code
      document.getElementById('user-code').textContent = code
      const link = document.getElementById('open-link')
      link.href = `https://microsoft.com/link?otc=${encodeURIComponent(code)}`
      show('code-panel')
    }

    if (data.status === 'complete') {
      clearInterval(pollTimer)
      const fin = await fetch(`/auth/device/complete/${authId}`, { method: 'POST' })
      if (fin.ok) {
        location.href = '/dashboard'
        return
      }
      const err = await fin.json().catch(() => ({}))
      fail(err.error === 'still_pending' ? 'Still waiting — finish sign-in on Microsoft first.' : 'Could not finish sign-in.')
      return
    }

    if (data.status === 'error') {
      fail(data.error || 'Microsoft sign-in failed.')
    }
  } catch (e) {
    fail('Lost connection to server.')
  }
}

async function start () {
  show('loading')
  authId = null
  if (pollTimer) clearInterval(pollTimer)

  try {
    const res = await fetch('/auth/device/start', { method: 'POST' })
    const data = await res.json()
    if (!data.authId) throw new Error('no_auth_id')
    authId = data.authId
    pollTimer = setInterval(pollStatus, 2000)
    pollStatus()
  } catch (e) {
    fail('Could not start sign-in.')
  }
}

document.getElementById('btn-retry')?.addEventListener('click', start)
start()