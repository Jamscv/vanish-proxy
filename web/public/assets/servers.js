let selected = null

const SERVER_META = {
  lifeboat: { icon: '🛟', desc: 'Full module suite with pack injection, disabler integration, and linked account support.' }
}

async function boot () {
  const user = await Site.requireAuth()
  if (!user) return

  if (user.serverMode) {
    location.href = '/dashboard'
    return
  }

  const { data } = await Site.api('/api/servers')
  const servers = data?.servers || []
  const grid = document.getElementById('server-grid')
  if (!grid) return
  grid.innerHTML = ''

  for (const s of servers) {
    const meta = SERVER_META[s.id] || {}
    const card = document.createElement('button')
    card.type = 'button'
    card.className = `card card-interactive server-card${s.active ? ' featured' : ''}${s.active ? '' : ' locked'}`
    card.innerHTML = `
      <div>
        <span class="server-badge ${s.active ? 'badge-live' : 'badge-soon'}">${s.active ? 'Available' : 'Soon'}</span>
        <div class="server-icon">${meta.icon || '◈'}</div>
        <h2 style="margin-bottom:0.4rem;font-size:1.35rem;">${s.name}</h2>
        <p class="text-sm text-muted" style="margin-bottom:0.85rem;max-width:36rem;">${meta.desc || 'Paradox proxy destination.'}</p>
        <p class="mono text-sm" style="color:var(--dim);">Protocol ${s.protocol} · ${s.host}:${s.port}</p>
      </div>
      ${s.active ? '<div style="text-align:center;"><span class="status-pill ok">Select to continue</span></div>' : ''}
    `
    if (s.active) {
      card.addEventListener('click', () => {
        selected = s.id
        document.querySelectorAll('.server-card').forEach(c => c.classList.remove('selected'))
        card.classList.add('selected')
        const btn = document.getElementById('btn-continue')
        if (btn) btn.disabled = false
        const hint = document.getElementById('select-hint')
        if (hint) hint.textContent = `${s.name} selected — continue to dashboard`
      })
    }
    grid.appendChild(card)
  }

  const coming = document.createElement('div')
  coming.className = 'card server-card locked'
  coming.innerHTML = `
    <span class="server-badge badge-soon">Coming soon</span>
    <div class="server-icon">◇</div>
    <h3 style="margin-bottom:0.35rem;">More servers</h3>
    <p class="text-sm text-muted">Hypixel, CubeCraft, The Hive, and more — multi-server support is built into the platform.</p>
  `
  grid.appendChild(coming)
}

document.getElementById('btn-continue')?.addEventListener('click', async () => {
  if (!selected) return
  const btn = document.getElementById('btn-continue')
  btn.disabled = true
  btn.textContent = 'Loading…'
  try {
    const { res } = await Site.api('/api/server/select', {
      method: 'POST',
      body: JSON.stringify({ mode: selected })
    })
    if (res.ok) location.href = '/dashboard'
    else Site.toast('Could not select server.')
  } catch (e) {
    Site.toast('Connection error.')
  }
  btn.disabled = false
  btn.textContent = 'Continue to dashboard'
})

boot()