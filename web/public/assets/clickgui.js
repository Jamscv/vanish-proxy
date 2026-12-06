(() => {
  const categoryFor = name => {
    const n = name.toLowerCase()
    if (/aura|aimbot|combat|reach|tracer|crit/.test(n)) return 'Combat'
    if (/fly|noclip|tp|move|fall/.test(n)) return 'Movement'
    if (/ore|chest|block|mine|world/.test(n)) return 'World'
    if (/bright|array|radar|esp|render/.test(n)) return 'Render'
    if (/chat|message/.test(n)) return 'Chat'
    if (/network|packet|ping/.test(n)) return 'Network'
    if (/account|config|player/.test(n)) return 'Player'
    return 'Misc'
  }
  async function init() {
    const root = document.getElementById('module-columns')
    const query = document.getElementById('module-search')
    const gui = document.getElementById('clickgui')
    let saved = {}
    try {
      saved = JSON.parse(localStorage.getItem('vanish-gui')) || {}
    } catch {}
    document.addEventListener('keydown', event => {
      const target = event.target
      if (event.code !== 'Insert' || event.repeat) return
      if (target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea'))) return
      event.preventDefault()
      gui.hidden = !gui.hidden
    })
    let modules = []
    try { const res = await fetch('/api/modules'); if (!res.ok) throw Error(); modules = (await res.json()).modules }
    catch { root.textContent = 'Module inventory could not be loaded.'; return }
    query.addEventListener('input', render)
    document.getElementById('module-count').textContent = String(modules.length).padStart(2, '0')
    function render() {
      const needle = query.value.trim().toLowerCase()
      const groups = new Map()
      modules.filter(m => m.name.toLowerCase().includes(needle)).forEach(m => {
        const cat = m.category && m.category !== 'Misc' ? m.category : categoryFor(m.name)
        if (!groups.has(cat)) groups.set(cat, [])
        groups.get(cat).push(m)
      })
      root.innerHTML = [...groups].map(([cat, list], index) => {
        const position = saved[cat]
        const left = Number.isFinite(position?.x)
          ? `clamp(0px, ${position.x}px, 100% - var(--panel-width))`
          : `calc(8px + ${index} * (var(--panel-width) + 12px))`
        const top = Number.isFinite(position?.y) ? `${position.y}px` : '8px'
        return `<section class="module-column ${position?.folded ? 'folded' : ''}" data-category="${cat}" style="left:${left};top:${top}"><button class="column-head" type="button"><span>${cat.toUpperCase()}</span><span class="fold-mark">${position?.folded ? '+' : '−'}</span></button><div class="column-list">${list.map(m => `<button class="module-row ${m.enabled ? 'is-on' : ''}" type="button" aria-label="${m.name}${m.enabled ? ', active' : ', inactive'}"><span class="state-dot"></span><span>${m.name}</span>${m.hasSettings ? '<span class="setting-mark">⚙</span>' : ''}</button>`).join('')}</div></section>`
      }).join('') || '<p class="gui-loading">No matching modules.</p>'
      root.querySelectorAll('.module-column').forEach(panel => {
        const header = panel.querySelector('.column-head')
        let dragged = false
        header.onclick = () => {
          if (dragged) { dragged = false; return }
          panel.classList.toggle('folded')
          header.querySelector('.fold-mark').textContent = panel.classList.contains('folded') ? '+' : '−'
          saved[panel.dataset.category] = { ...saved[panel.dataset.category], folded: panel.classList.contains('folded') }
          localStorage.setItem('vanish-gui', JSON.stringify(saved))
        }
        header.onpointerdown = event => {
          if (event.button !== 0) return
          dragged = false
          const startX = event.clientX - panel.offsetLeft
          const startY = event.clientY - panel.offsetTop
          header.setPointerCapture(event.pointerId)
          const move = moveEvent => {
            if (!dragged && Math.hypot(moveEvent.clientX - event.clientX, moveEvent.clientY - event.clientY) < 4) return
            dragged = true
            const maxX = Math.max(0, root.scrollWidth - panel.offsetWidth)
            const maxY = Math.max(0, root.clientHeight - panel.offsetHeight)
            panel.style.left = Math.max(0, Math.min(maxX, moveEvent.clientX - startX)) + 'px'
            panel.style.top = Math.max(0, Math.min(maxY, moveEvent.clientY - startY)) + 'px'
          }
          const stop = () => {
            header.removeEventListener('pointermove', move)
            if (!dragged) return
            const old = saved[panel.dataset.category] || {}
            saved[panel.dataset.category] = { ...old, x: panel.offsetLeft, y: panel.offsetTop }
            localStorage.setItem('vanish-gui', JSON.stringify(saved))
          }
          header.addEventListener('pointermove', move)
          header.addEventListener('lostpointercapture', stop, { once: true })
        }
      })
    }
    render()
  }
  window.ClickGUI = { init }
})()
