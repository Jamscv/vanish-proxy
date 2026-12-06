'use strict'

const { spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
const path = require('node:path')
const fs = require('node:fs')
const { randomBytes } = require('node:crypto')

const allowed = new Set(['arraylist', 'joinmessage', 'automine', 'lifeboatmode'])
function virtualKey (code) {
  if (typeof code !== 'string') return null
  if (/^Key[WASDEQTB]$/.test(code) || /^Digit[1-9]$/.test(code) || /^(F1|F2|F5|F11)$/.test(code)) return null
  if (/^(Key[A-Z]|Digit[0-9])$/.test(code)) return code.charCodeAt(code.length - 1)
  if (/^F(?:[1-9]|1[12])$/.test(code)) return 111 + Number(code.slice(1))
  return { Delete: 46, Home: 36, End: 35, PageUp: 33, PageDown: 34 }[code] || null
}

function bindings (snapshot) {
  if (snapshot.state !== 'Connected' || snapshot.players !== 1) return new Map()
  return new Map(Object.entries(snapshot.modules || {})
    .filter(([id, state]) => allowed.has(id) && Number.isInteger(virtualKey(state.keybind)) && typeof state.enabled === 'boolean')
    .map(([id, state]) => [state.keybind, { id, enabled: state.enabled }]))
}

class WindowsCompanion {
  constructor (relay) {
    this.relay = relay
    this.state = 'Stopped'
    this.focused = false
  }

  status () {
    return { state: this.state, focused: this.focused, overlay: !!this.overlay, keybindMode: !!this.keybindMode, keybindPending: !!this.keybindPending, bindings: [...bindings(this.relay.moduleSnapshot()).keys()] }
  }

  start (overlay = false) {
    if (this.child) return
    if (process.platform !== 'win32') throw Error('Windows required')
    if (overlay && !fs.existsSync(path.join(__dirname, '..', 'companion', 'runtime', 'lib', 'net462', 'Microsoft.Web.WebView2.Wpf.dll'))) {
      throw Error('Install the WebView2 SDK with companion/setup-overlay.ps1')
    }
    this.overlay = overlay
    this.overlayToken = overlay ? randomBytes(32).toString('hex') : null
    this.state = 'Starting'
    this.focused = false
    const shell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const script = path.join(__dirname, '..', 'companion', 'windows.ps1')
    const child = spawn(shell, ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'RemoteSigned', '-File', script, ...(overlay ? ['-Overlay'] : [])],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
    this.child = child
    if (overlay) child.stdin.write(this.overlayToken + '\n')
    let lastKeys
    const sync = () => {
      if (this.state !== 'Running') return
      const keys = [...bindings(this.relay.moduleSnapshot()).keys()].map(virtualKey).join(',')
      if (keys === lastKeys) return
      lastKeys = keys
      child.stdin.write(keys + '\n')
    }
    const timer = setTimeout(() => { this.state = 'Error'; child.kill() }, 12000)
    timer.unref()
    const lines = createInterface({ input: child.stdout })
    lines.on('line', line => {
      if (this.child !== child || this.state === 'Stopping' || this.state === 'Error') return
      if (line === 'ready') {
        clearTimeout(timer)
        this.state = 'Running'
        sync()
      } else if (line === 'focused' || line === 'unfocused') {
        this.focused = line === 'focused'
      } else if (line === 'mode:on' || line === 'mode:off') {
        this.keybindMode = line === 'mode:on'
        this.keybindPending = false
      } else if (this.state === 'Running' && this.focused && this.keybindMode && /^key:\d{2,3}$/.test(line)) {
        const key = Number(line.slice(4))
        const target = [...bindings(this.relay.moduleSnapshot())].find(([code]) => virtualKey(code) === key)?.[1]
        if (target) {
          try { this.relay.moduleCommand(target.id, 'enabled', !target.enabled) } catch {}
        }
      }
    })
    const finish = () => {
      if (this.child !== child) return
      clearTimeout(timer)
      clearTimeout(this.stopTimer)
      lines.close()
      this.relay.off('update', sync)
      this.child = null
      this.overlayToken = null
      this.overlay = false
      this.focused = false
      this.keybindMode = false
      this.keybindPending = false
      this.state = this.state === 'Stopping' ? 'Stopped' : 'Error'
    }
    child.once('error', finish)
    child.once('close', finish)
    child.stdin.on('error', () => child.kill())
    this.relay.on('update', sync)
  }

  stop () {
    if (!this.child) { this.state = 'Stopped'; return }
    if (this.state === 'Stopping') return
    this.state = 'Stopping'
    this.overlayToken = null
    const child = this.child
    child.stdin.end()
    this.stopTimer = setTimeout(() => child.kill(), 2000)
    this.stopTimer.unref()
  }

  setKeybindMode (enabled) {
    if (this.state !== 'Running' || !this.child?.stdin.writable) throw Error('Start Companion first')
    if (enabled && !bindings(this.relay.moduleSnapshot()).size) throw Error('Connect a verified player and assign an eligible key')
    this.keybindPending = enabled && !this.keybindMode
    this.child.stdin.write(enabled ? 'arm\n' : 'disarm\n')
  }
}

module.exports = { WindowsCompanion, bindings, virtualKey }
