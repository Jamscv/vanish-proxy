let selected = null

const SERVER_META = {
  lifeboat: { icon: '🛟', desc: 'Bedrock 1.26.30 · Pack injection for OreESP & HUD · Lifeboat disabler · AutoMine vein mining · Fly, KillAura, BlockTP, and 20+ modules after void-lobby verification.' }
}

async function boot () {
  const user = Site.peekBoot() || await Site.requireAuth()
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
    card.className = `card card-interactive server-card${s.active ? ' featured' : ' locked'}`
    card.innerHTML = `
      <span class="server-badge ${s.active ? 'badge badge-live' : 'badge-soon'}">${s.active ? 'Live' : 'Soon'}</span>
      <div class="server-icon">${meta.icon || '◈'}</div>
      <div class="server-body">
        <h2>${s.name}</h2>
        <p class="text-sm text-muted" style="margin-top:0.5rem;">${meta.desc}</p>
        <p class="mono text-sm" style="color:var(--dim);margin-top:0.75rem;">${s.host}:${s.port}</p>
      </div>
    `
    if (s.active) {
      card.addEventListener('click', () => {
        selected = s.id
        document.querySelectorAll('.server-card').forEach(c => c.classList.remove('selected'))
        card.classList.add('selected')
        const btn = document.getElementById('btn-continue')
        if (btn) btn.disabled = false
      })
    }
    grid.appendChild(card)
  }
}

document.getElementById('btn-continue')?.addEventListener('click', async () => {
  if (!selected) return
  const btn = document.getElementById('btn-continue')
  btn.disabled = true
  try {
    const { res } = await Site.api('/api/server/select', {
      method: 'POST',
      body: JSON.stringify({ mode: selected })
    })
    if (res.ok) location.href = '/dashboard'
    else Site.toast(res.status === 401 ? 'Session expired — log in again.' : 'Could not select server.')
  } catch (e) {
    Site.toast('Connection error.')
  }
  btn.disabled = false
})

boot()