(() => {
  let initialized = false
  const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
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
    if (initialized) return
    initialized = true
    const root = document.getElementById('module-columns')
    const query = document.getElementById('module-search')
    const gui = document.getElementById('clickgui')
    const overlay = new URLSearchParams(location.search).get('overlay') === '1'
    if (overlay) document.documentElement.classList.add('vanish-overlay')
    let saved = {}
    try {
      saved = JSON.parse(localStorage.getItem('vanish-gui')) || {}
    } catch {}
    let modules = []
    let inventoryVersion = ''
    let live = null
    let expanded = null
    let capturing = null
    const pressed = new Set()
    let keyMessage = ''
    const keyLabel = code => code?.replace(/^Key(?=[A-Z]$)|^Digit(?=\d$)/, '') || 'Unassigned'
    function updateKeybinds () {
      root.querySelectorAll('[data-keybind]').forEach(button => {
        const id = button.dataset.keybind
        button.disabled = live?.[id]?.keybind === undefined
        button.textContent = capturing === id ? 'Press any key...' : `Keybind: ${keyLabel(live?.[id]?.keybind)}`
      })
      root.querySelectorAll('[data-key-label]').forEach(badge => {
        const code = live?.[badge.dataset.keyLabel]?.keybind
        badge.textContent = code ? keyLabel(code) : ''
      })
    }
    document.addEventListener('keyup', event => pressed.delete(event.code))
    window.addEventListener('blur', () => {
      pressed.clear()
      capturing = null
      updateKeybinds()
    })
    document.addEventListener('keydown', async event => {
      const target = event.target
      if (event.repeat || event.isComposing || pressed.has(event.code) ||
          (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, [role="textbox"]')))) return
      if (capturing) {
        event.preventDefault()
        pressed.add(event.code)
        if (event.code === 'Insert') {
          keyMessage = 'INSERT is reserved for ClickGUI.'
          status.textContent = keyMessage
          return
        }
        const id = capturing
        capturing = null
        updateKeybinds()
        if (event.code !== 'Escape') await change(id, 'keybind', event.code === 'Backspace' ? null : event.code)
        return
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.code === 'Insert') {
        if (overlay) return
        event.preventDefault()
        gui.hidden = !gui.hidden
        return
      }
      const match = Object.entries(live || {}).find(([, entry]) => entry.keybind === event.code)
      if (!match) return
      event.preventDefault()
      pressed.add(event.code)
      await change(match[0], 'enabled', !match[1].enabled)
    })
    const selectedTypes = {}
    const list = document.getElementById('active-arraylist')
    if (overlay) document.body.append(list)
    const status = document.getElementById('module-status')
    const visualDefaults = { x: 0, y: 0, scale: 1, opacity: 0.85, color: '#991b1b', animation: true }
    let visual = { ...visualDefaults }
    try { visual = { ...visual, ...JSON.parse(localStorage.getItem('vanish-arraylist')) } } catch {}
    async function refreshInventory () {
      const res = await fetch('/api/modules', { cache: 'no-store' })
      if (!res.ok) throw Error('Inventory unavailable')
      const next = (await res.json()).modules
      const encoded = JSON.stringify(next)
      if (encoded === inventoryVersion) return false
      inventoryVersion = encoded
      modules = next
      document.getElementById('module-count').textContent = String(modules.length).padStart(2, '0')
      return true
    }
    try { await refreshInventory() }
    catch { root.textContent = 'Module inventory could not be loaded.'; return }
    query.addEventListener('input', render)
    document.getElementById('module-count').textContent = String(modules.length).padStart(2, '0')
    let syncVersion = 0
    async function sync () {
      const version = ++syncVersion
      let snapshot = null
      try {
        const response = await fetch('/api/proxy/modules')
        if (response.ok) {
          const data = await response.json()
          snapshot = data.modules
          if (overlay && data.arraylistAppearance) visual = { ...visualDefaults, ...data.arraylistAppearance }
        }
      } catch {}
      if (version !== syncVersion) return
      live = snapshot
      if (capturing && live?.[capturing]?.keybind === undefined) capturing = null
      status.textContent = keyMessage || (live ? 'Left click: details · Right click: switch' : 'Unlock Proxy and connect one player to control modules')
      updateKeybinds()
      root.querySelectorAll('.module-row').forEach(row => {
        row.classList.toggle('is-on', live?.[row.dataset.id]?.enabled === true)
        row.classList.toggle('is-unavailable', !live?.[row.dataset.id] || row.dataset.available !== 'true')
      })
      root.querySelectorAll('[data-setting]').forEach(input => {
        const id = input.closest('.module-item').querySelector('.module-row').dataset.id
        const value = live?.[id]?.settings?.[input.dataset.setting]
        const definition = modules.find(module => module.id === id)?.settings?.find(setting => setting.id === input.dataset.setting)
        input.disabled = value === undefined
        if (typeof value === 'boolean') input.checked = value
        else if (typeof value === 'number' && document.activeElement !== input) input.value = value
        else if (typeof value === 'string' && document.activeElement !== input) input.value = value
        if (input.nextElementSibling) input.nextElementSibling.textContent = value === undefined
          ? (definition?.default === undefined ? '—' : String(definition.default))
          : String(value)
      })
      root.querySelectorAll('[data-type-select]').forEach(select => {
        const id = select.closest('.module-item').querySelector('.module-row').dataset.id
        const value = live?.[id]?.settings?.types?.[select.value]
        const toggle = select.closest('.module-item').querySelector('[data-type-toggle]')
        toggle.checked = value === true
        toggle.disabled = typeof value !== 'boolean'
        toggle.nextElementSibling.textContent = typeof value === 'boolean' ? String(value) : '—'
      })
      root.querySelectorAll('[data-action]').forEach(button => { button.disabled = !live })
      root.querySelectorAll('[data-reset]').forEach(button => {
        button.disabled = button.dataset.reset !== 'arraylist' && !live?.[button.dataset.reset]
      })
      renderArrayList()
    }
    async function change (id, setting, value) {
      if (!live?.[id]) return
      keyMessage = ''
      try {
      const response = await fetch(`/api/proxy/modules/${encodeURIComponent(id)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ setting, value })
      })
      if (!response.ok) keyMessage = (await response.json()).error || `Module change failed (${response.status})`
      await sync()
      } catch { status.textContent = keyMessage = 'Could not update module.' }
    }
    function renderArrayList () {
      const activeModules = modules.filter(m => m.id !== 'arraylist' && live?.[m.id]?.enabled)
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.font = getComputedStyle(list).font
      activeModules.sort((a, b) => ctx.measureText(b.name).width - ctx.measureText(a.name).width)
      list.style.setProperty('--array-color', visual.color)
      list.style.opacity = visual.opacity
      list.style.transform = `translate(${visual.x}px, ${visual.y}px) scale(${visual.scale})`
      list.classList.toggle('no-motion', !visual.animation)
      const active = new Set(activeModules.map(mod => mod.id))
      list.querySelectorAll('[data-module]').forEach(row => { if (!active.has(row.dataset.module)) row.remove() })
      activeModules.forEach((mod, index) => {
        let row = [...list.children].find(entry => entry.dataset.module === mod.id)
        if (!row) {
          row = document.createElement('div')
          row.className = 'array-entry'
          row.dataset.module = mod.id
          list.append(row)
        }
        const code = live[mod.id].keybind
        const label = code ? `${mod.name} · ${keyLabel(code)}` : mod.name
        if (row.textContent !== label) row.textContent = label
        row.style.order = index
      })
      list.hidden = !live?.arraylist?.enabled || !activeModules.length
    }
    function settingMarkup (m, s) {
      const value = live?.[m.id]?.settings?.[s.id]
      const shown = value === undefined ? s.default : value
      if (s.type === 'typeMap') {
        const selected = selectedTypes[m.id] || s.options[0]?.id
        const checked = value?.[selected]
        return `<label class="module-setting">Type<select data-type-select>${s.options.map(option => `<option value="${escape(option.id)}" ${option.id === selected ? 'selected' : ''}>${escape(option.label)}</option>`).join('')}</select></label><label class="module-setting">Enabled<input data-type-toggle type="checkbox" ${checked ? 'checked' : ''} ${typeof checked === 'boolean' ? '' : 'disabled'}><output>${typeof checked === 'boolean' ? checked : '—'}</output></label>`
      }
      if (s.type === 'boolean') return `<label class="module-setting">${escape(s.id)}<input data-setting="${escape(s.id)}" type="checkbox" ${shown ? 'checked' : ''} ${value === undefined ? 'disabled' : ''}><output>${shown === undefined ? '—' : shown}</output></label>`
      if (s.type === 'text') return `<label class="module-setting">${escape(s.id)}<input data-setting="${escape(s.id)}" type="text" maxlength="${s.maxLength}" value="${escape(shown ?? '')}" ${value === undefined ? 'disabled' : ''}><output>${escape(shown || 'all')}</output></label>`
      if (s.type === 'integer') return `<label class="module-setting">${escape(s.id)}<input data-setting="${escape(s.id)}" type="number" min="${s.min}" step="${s.step}" value="${Number(shown ?? s.min)}" ${value === undefined ? 'disabled' : ''}><output>${shown ?? '—'}</output></label>`
      return `<label class="module-setting">${escape(s.id)}<input data-setting="${escape(s.id)}" type="range" min="${s.min}" max="${s.max}" step="${s.step}" value="${Number(shown ?? s.min)}" ${value === undefined ? 'disabled' : ''}><output>${shown ?? '—'}</output></label>`
    }
    function actionMarkup (m) {
      return (m.actions || []).map(action => `<div class="module-action" data-action-form="${escape(action.id)}">${action.fields.map(field => `<label class="module-setting">${escape(field.id)}<input data-action-field="${escape(field.id)}" type="${field.type === 'number' ? 'number' : 'text'}" ${field.type === 'number' ? `min="${field.min}" max="${field.max}" step="${field.step ?? 'any'}"` : `maxlength="${field.maxLength}"`} ${m.id === 'surfacetp' && field.id === 'y' ? `value="${Number(live?.surfacetp?.defaultY ?? 90)}"` : ''}></label>`).join('')}<button class="module-action-button" type="button" data-action="${escape(action.id)}" ${live ? '' : 'disabled'}>${escape(action.label)}</button></div>`).join('')
    }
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
        return `<section class="module-column ${position?.folded ? 'folded' : ''}" data-category="${escape(cat)}" style="left:${left};top:${top}"><button class="column-head" type="button"><span>${escape(cat.toUpperCase())}</span><span class="fold-mark">${position?.folded ? '+' : '−'}</span></button><div class="column-list">${list.map(m => `<div class="module-item"><button class="module-row ${live?.[m.id]?.enabled ? 'is-on' : ''} ${m.available && live?.[m.id] ? '' : 'is-unavailable'}" data-id="${escape(m.id)}" data-kind="${escape(m.kind)}" type="button"><span class="state-dot"></span><span>${escape(m.name)}</span>${m.settings?.length || m.actions?.length || m.id === 'arraylist' ? '<span class="setting-mark">⚙</span>' : ''}</button><div class="module-settings" ${expanded === m.id ? '' : 'hidden'}>${(m.settings || []).map(s => settingMarkup(m, s)).join('')}${actionMarkup(m)}${m.id === 'arraylist' ? [['x', -300, 300, 1], ['y', 0, 300, 1], ['scale', .5, 2, .1], ['opacity', .2, 1, .05]].map(([id, min, max, step]) => `<label class="module-setting">${id}<input data-visual="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${visual[id]}"></label>`).join('') + `<label class="module-setting">Color<input data-visual="color" type="color" value="${escape(visual.color)}"></label><label class="module-setting">Animation<input data-visual="animation" type="checkbox" ${visual.animation ? 'checked' : ''}></label>` : ''}${!m.settings?.length && !m.actions?.length && m.id !== 'arraylist' ? '<span class="setting-empty">No adjustable settings</span>' : ''}</div></div>`).join('')}</div></section>`
      }).join('') || '<p class="gui-loading">No matching modules.</p>'
      root.querySelectorAll('.module-row').forEach(row => {
        const module = modules.find(m => m.id === row.dataset.id)
        row.dataset.available = String(module.available)
        const pending = module?.pendingReason
        if (pending) {
          row.title = pending
          const badge = document.createElement('span')
          badge.className = 'pending-mark'
          badge.textContent = module.kind === 'service' ? 'INTERNAL' : module.kind === 'client' ? 'CLIENT' : 'PENDING'
          row.append(badge)
          const note = document.createElement('p')
          note.className = 'setting-empty'
          note.textContent = pending
          row.nextElementSibling.prepend(note)
        }
        const details = row.nextElementSibling
        if (module.available && module.kind === 'switch') {
          const badge = document.createElement('span')
          badge.className = 'module-key-label'
          badge.dataset.keyLabel = module.id
          row.append(badge)
          const button = document.createElement('button')
          button.type = 'button'
          button.className = 'module-action-button'
          button.dataset.keybind = module.id
          button.onclick = () => {
            keyMessage = ''
            capturing = module.id
            updateKeybinds()
          }
          details.append(button)
        }
        const description = document.createElement('p')
        description.className = 'setting-empty'
        description.textContent = module.description
        details.prepend(description)
        const settingHelp = { range: 'Maximum distance in blocks', smooth: 'Maximum aim rotation per input', cps: 'Maximum attacks per second', filter: 'Block name filter. Leave blank for all types.', tracers: 'Draw lines toward tracked storage', types: 'Choose which block types to show' }
        details.querySelectorAll('[data-setting], [data-type-select]').forEach(input => {
          const help = module.settings.find(setting => setting.id === input.dataset.setting)?.description ||
            settingHelp[input.dataset.setting || 'types']
          if (help) input.closest('label').title = help
        })
        if ((module.available && module.kind === 'switch') || module.id === 'surfacetp') {
          const reset = document.createElement('button')
          reset.type = 'button'
          reset.className = 'module-action-button'
          reset.textContent = 'Reset Settings'
          reset.dataset.reset = module.id
          reset.disabled = module.id !== 'arraylist' && !live?.[module.id]
          reset.onclick = async () => {
            if (module.id === 'arraylist') {
              visual = { ...visualDefaults }
              localStorage.removeItem('vanish-arraylist')
              changeAppearance()
              render()
              renderArrayList()
            }
            if (live?.[module.id]) await change(module.id, 'reset', null)
          }
          details.append(reset)
        }
        row.onclick = () => { expanded = expanded === row.dataset.id ? null : row.dataset.id; render() }
        row.oncontextmenu = event => { event.preventDefault(); if (module.available && row.dataset.kind === 'switch' && live?.[row.dataset.id]) change(row.dataset.id, 'enabled', !live[row.dataset.id].enabled) }
      })
      updateKeybinds()
      root.querySelectorAll('[data-setting]').forEach(input => {
        input.oninput = () => { input.nextElementSibling.textContent = input.type === 'checkbox' ? String(input.checked) : input.value }
        input.onchange = () => change(input.closest('.module-item').querySelector('.module-row').dataset.id, input.dataset.setting, input.type === 'checkbox' ? input.checked : input.type === 'text' ? input.value.trim() : Number(input.value))
      })
      root.querySelectorAll('[data-type-select]').forEach(select => {
        select.onchange = () => { selectedTypes[select.closest('.module-item').querySelector('.module-row').dataset.id] = select.value; sync() }
      })
      root.querySelectorAll('[data-type-toggle]').forEach(input => {
        input.onchange = () => {
          const item = input.closest('.module-item')
          change(item.querySelector('.module-row').dataset.id, 'types', { id: item.querySelector('[data-type-select]').value, enabled: input.checked })
        }
      })
      root.querySelectorAll('[data-action]').forEach(button => {
        button.onclick = () => {
          const form = button.closest('[data-action-form]')
          const fields = {}
          form.querySelectorAll('[data-action-field]').forEach(input => { fields[input.dataset.actionField] = input.type === 'number' ? (input.value === '' ? null : Number(input.value)) : input.value.trim() })
          change(button.closest('.module-item').querySelector('.module-row').dataset.id, 'action', { id: button.dataset.action, fields })
        }
      })
      root.querySelectorAll('[data-visual]').forEach(input => {
        input.oninput = () => {
          visual[input.dataset.visual] = input.type === 'checkbox' ? input.checked : input.type === 'color' ? input.value : Number(input.value)
          localStorage.setItem('vanish-arraylist', JSON.stringify(visual))
          changeAppearance()
          renderArrayList()
        }
      })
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
    let appearanceTimer
    function changeAppearance () {
      clearTimeout(appearanceTimer)
      appearanceTimer = setTimeout(() => {
        fetch('/api/proxy/modules/arraylist', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ setting: 'appearance', value: visual })
        }).catch(() => {})
      }, 200)
    }
    if (!overlay && localStorage.getItem('vanish-arraylist')) changeAppearance()
    render()
    await sync()
    async function poll () {
      await sync()
      try { if (await refreshInventory()) render() } catch {}
      setTimeout(poll, 750)
    }
    if (overlay) {
      const events = new EventSource('/api/proxy/modules/stream')
      events.onmessage = () => sync()
      window.addEventListener('pagehide', () => events.close(), { once: true })
    }
    setTimeout(poll, 750)
  }
  window.ClickGUI = { init }
})()
