let selected = null

const SERVER_META = {
  lifeboat: {
    desc: 'The full Paradox experience — every combat, mining, and movement module tuned for Lifeboat PvP and survival.',
    features: ['KillAura', 'AutoMine', 'Fly', 'OreESP', 'Disabler', '20+ modules']
  }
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

  const lifeboatIcon = window.Icons ? Icons.svg('lifeboat') : ''

  for (const s of servers) {
    const meta = SERVER_META[s.id] || {}
    const card = document.createElement('button')
    card.type = 'button'
    card.className = `card card-hover server-card${s.active ? ' featured' : ' locked'}`
    const tags = (meta.features || []).map(f => `<span class="feature-tag">${f}</span>`).join('')
    card.innerHTML = `
      <span class="server-badge ${s.active ? 'badge-live' : 'badge-soon'}">${s.active ? 'Live' : 'Soon'}</span>
      <div class="server-icon-wrap">${lifeboatIcon}</div>
      <div class="server-body">
        <h2>${s.name}</h2>
        <p class="text-sm text-muted" style="margin-top:0.5rem;">${meta.desc || 'Coming soon.'}</p>
        ${tags ? `<div class="server-features">${tags}</div>` : ''}
        <p class="mono text-sm" style="color:var(--dim);margin-top:0.85rem;">${s.host}:${s.port}</p>
      </div>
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

  requestAnimationFrame(() => {
    grid.querySelectorAll('.server-card').forEach((c, i) => {
      c.classList.add('reveal')
      c.style.transitionDelay = `${i * 0.08}s`
      const io = new IntersectionObserver(entries => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('is-visible')
            io.unobserve(e.target)
          }
        }
      }, { threshold: 0.1 })
      io.observe(c)
    })
  })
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