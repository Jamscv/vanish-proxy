async function handleRegister (e) {
  e.preventDefault()
  const err = document.getElementById('form-error')
  err.textContent = ''
  const body = {
    username: document.getElementById('username').value,
    email: document.getElementById('email').value,
    password: document.getElementById('password').value
  }
  const btn = e.target.querySelector('button[type="submit"]')
  btn.disabled = true
  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
    const data = await res.json()
    if (!res.ok) {
      err.textContent = data.message || 'Registration failed.'
      return
    }
    location.href = '/servers'
  } catch (e) {
    err.textContent = 'Connection error.'
  } finally {
    btn.disabled = false
  }
}

async function handleLogin (e) {
  e.preventDefault()
  const err = document.getElementById('form-error')
  err.textContent = ''
  const body = {
    login: document.getElementById('login').value,
    password: document.getElementById('password').value
  }
  const btn = e.target.querySelector('button[type="submit"]')
  btn.disabled = true
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
    const data = await res.json()
    if (!res.ok) {
      err.textContent = 'Invalid username/email or password.'
      return
    }
    const next = Site.getNextParam()
    if (next) {
      location.href = next
      return
    }
    if (!data.account?.serverMode) location.href = '/servers'
    else location.href = '/dashboard'
  } catch (e) {
    err.textContent = 'Connection error.'
  } finally {
    btn.disabled = false
  }
}

document.getElementById('register-form')?.addEventListener('submit', handleRegister)
document.getElementById('login-form')?.addEventListener('submit', handleLogin)