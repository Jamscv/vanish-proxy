'use strict'

Site.initPage('proxy')

const unlock = document.getElementById('unlock')
const panel = document.getElementById('relay-panel')
const form = document.getElementById('relay-settings')
const status = document.getElementById('relay-state')
const feedback = document.getElementById('relay-feedback')
const address = document.getElementById('relay-address')
const log = document.getElementById('relay-log')
let events
let pending = false
let relayState = 'Stopped'

function updateButtons () {
  const transitional = relayState === 'Starting' || relayState === 'Stopping'
  form.elements.start.disabled = pending || transitional || !['Stopped', 'Error'].includes(relayState)
  form.elements.stop.disabled = pending || relayState === 'Stopped'
  form.elements.restart.disabled = pending || transitional
}

function render (data) {
  relayState = data.state
  status.textContent = relayState
  updateButtons()
  document.getElementById('relay-players').textContent = data.players
  document.getElementById('relay-lan').textContent = data.addresses.lan.join(', ') || 'None detected'
  const addresses = [data.addresses.localhost, ...(data.settings.lan ? data.addresses.lan : [])]
  if (address.options.length !== addresses.length || addresses.some((value, index) => address.options[index]?.value !== value)) {
    const previous = address.value
    address.replaceChildren(...addresses.map(value => new Option(value, value)))
    if (addresses.includes(previous)) address.value = previous
  }
  log.textContent = data.logs.map(entry => `${new Date(entry.at).toLocaleTimeString()}  ${entry.message}`).join('\n')
  log.scrollTop = log.scrollHeight
}

async function load () {
  const { res, data } = await Site.api('/api/proxy/status')
  unlock.hidden = res.status !== 401
  if (!res.ok) {
    if (res.status !== 401) feedback.textContent = 'Relay control is available through the local portal.'
    return
  }
  panel.hidden = false
  document.getElementById('relay-account').textContent = data.account || 'None selected'
  const versionSelect = form.elements.version
  const supported = data.versions || []
  versionSelect.replaceChildren(...supported.map(v => new Option(v, v)))
  if (supported.includes(data.settings.version)) versionSelect.value = data.settings.version
  else if (data.settings.version) feedback.textContent = `Configured version ${data.settings.version} is unsupported by the installed bedrock-protocol.`
  for (const [key, value] of Object.entries(data.settings)) {
    const input = form.elements[key]
    if (input.type === 'checkbox') input.checked = value
    else input.value = value
  }
  render(data)
  events?.close()
  events = new EventSource('/api/proxy/events')
  events.onmessage = event => render(JSON.parse(event.data))
  events.onerror = () => { status.textContent = 'Control connection unavailable' }
}

unlock.addEventListener('submit', async event => {
  event.preventDefault()
  try {
    const { res } = await Site.api('/api/proxy/unlock', { method: 'POST', body: JSON.stringify({ key: unlock.elements.key.value }) })
    unlock.reset()
    feedback.textContent = res.ok ? '' : 'Unable to unlock proxy control.'
    if (res.ok) await load()
  } catch { feedback.textContent = 'Unable to reach the local portal.' }
})

form.addEventListener('submit', async event => {
  event.preventDefault()
  const action = event.submitter.name
  const values = new FormData(form)
  const settings = {
    host: values.get('host')?.trim(), remotePort: Number(values.get('remotePort')),
    localPort: Number(values.get('localPort')), version: values.get('version')?.trim(),
    lan: values.has('lan'), offline: values.has('offline')
  }
  pending = true
  updateButtons()
  feedback.textContent = ''
  try {
    const { res, data } = await Site.api(`/api/proxy/${action}`, { method: 'POST', body: JSON.stringify(settings) })
    if (res.ok) render(data)
    else feedback.textContent = data?.error === 'relay_busy' ? 'Relay already running or changing state.' : `Relay command failed: ${data?.error || `HTTP ${res.status}`}`
  } catch { feedback.textContent = 'Unable to reach the local portal.' }
  finally { pending = false; updateButtons() }
})

document.getElementById('copy-address').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(address.value)
    feedback.textContent = 'Connection address copied.'
  } catch { feedback.textContent = 'Unable to copy the connection address.' }
})
load().catch(() => { feedback.textContent = 'Unable to reach the local portal.' })
