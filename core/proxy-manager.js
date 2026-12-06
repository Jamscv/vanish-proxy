'use strict'

const { fork } = require('node:child_process')
const { EventEmitter } = require('node:events')
const { writeFileSync, renameSync, rmSync, existsSync } = require('node:fs')
const { networkInterfaces } = require('node:os')
const { dirname, join } = require('node:path')
const { Config } = require('./config')

const messages = {
  starting: 'Starting relay.',
  listening: 'Relay is listening on UDP.',
  player: 'Player transport opened.',
  connecting: 'Opening connection to the destination.',
  connected: 'Player joined the destination.',
  left: 'Player transport closed.',
  stopped: 'Relay stopped.',
  upstream: 'Destination connection failed.',
  port_in_use: 'Local UDP port is already in use.',
  library_modified: 'Original Bedrock dependency required. Restore the pinned dependency without legacy install scripts.',
  listen_failed: 'Relay could not open its UDP listener.',
  startup_timeout: 'Relay did not report readiness in time.',
  exited: 'Relay process exited unexpectedly.'
}

class ProxyManager extends EventEmitter {
  constructor (configFile) {
    super()
    this.configFile = configFile
    this.child = null
    this.state = 'Stopped'
    this.players = new Map()
    this.logs = []
    this.busy = false
  }

  snapshot () {
    const { proxy, destination } = new Config(this.configFile).data
    const lan = Object.values(networkInterfaces()).flat()
      .filter(n => !n.internal && n.family === 'IPv4').map(n => `${n.address}:${proxy.port}`)
    return {
      state: this.state,
      players: this.players.size,
      versions: Object.keys(require('bedrock-protocol/src/options').Versions).filter(v => /^1\.26\./.test(v)),
      settings: { host: destination.host, remotePort: destination.port, offline: destination.offline, localPort: proxy.port, version: proxy.version, lan: proxy.host === '0.0.0.0' },
      addresses: { localhost: `127.0.0.1:${proxy.port}`, lan },
      logs: this.logs
    }
  }

  publish (event) {
    this.logs.push({ at: new Date().toISOString(), message: messages[event] })
    if (this.logs.length > 60) this.logs.shift()
    this.emit('update')
  }

  publishDetail (message) {
    this.logs.push({ at: new Date().toISOString(), message: String(message).slice(0, 500) })
    if (this.logs.length > 60) this.logs.shift()
    this.emit('update')
  }

  save (body) {
    const { host, remotePort, offline, localPort, version, lan } = body || {}
    const validPort = p => Number.isInteger(p) && p >= 1 && p <= 65535
    const { Versions } = require('bedrock-protocol/src/options')
    if (typeof host !== 'string' || host.length > 253 || !/^[a-z\d][a-z\d.-]*$/i.test(host) ||
        !validPort(remotePort) || !validPort(localPort) || typeof version !== 'string' ||
        !Object.hasOwn(Versions, version) || typeof lan !== 'boolean' || typeof offline !== 'boolean') {
      throw Object.assign(new Error('invalid_settings'), { status: 400 })
    }
    const config = new Config(this.configFile)
    Object.assign(config.data.destination, { host, port: remotePort, offline })
    Object.assign(config.data.proxy, { port: localPort, version, host: lan ? '0.0.0.0' : '127.0.0.1' })
    const temporary = `${this.configFile}.${process.pid}.tmp`
    try {
      writeFileSync(temporary, JSON.stringify(config.data, null, 2), { mode: 0o600 })
      renameSync(temporary, this.configFile)
    } finally {
      rmSync(temporary, { force: true })
    }
  }

  async command (action, settings) {
    if (this.busy || (action === 'start' && this.child)) {
      throw Object.assign(new Error('relay_busy'), { status: 409 })
    }
    this.busy = true
    try {
      if (action !== 'stop') this.save(settings)
      if (action !== 'start') await this.stop()
      if (action !== 'stop') this.start()
    } finally {
      this.busy = false
    }
  }

  start () {
    const cwd = dirname(this.configFile)
    const isolatedNode = join(dirname(cwd), 'Vanish NetherNet Runtime', 'node-v26.14.0-win-x64', 'node.exe')
    const execPath = existsSync(isolatedNode) ? isolatedNode : process.execPath
    const child = fork(join(cwd, 'proxy.js'), ['--managed'], {
      cwd,
      execPath,
      stdio: ['ignore', 'ignore', 'pipe', 'ipc']
    })
    this.child = child
    child.stderr.on('data', chunk => {
      const line = String(chunk).trim()
      if (line) this.publishDetail(`Relay: ${line}`)
    })
    this.listening = false
    this.state = 'Starting'
    this.publish('starting')
    const timeout = setTimeout(() => {
      this.state = 'Error'
      this.publish('startup_timeout')
      child.kill()
    }, 15000)
    child.on('message', ({ type, id, code, stage }) => {
      if (this.child !== child || this.stopping) return
      if (type === 'stage') {
        if (['raknet_connected', 'login_verified', 'identity_or_cache_rejected'].includes(stage)) this.publishDetail(`Connection stage: ${stage}`)
        return
      }
      switch (type) {
        case 'listening': clearTimeout(timeout); this.listening = true; break
        case 'player': this.players.set(id, 'player'); break
        case 'connecting':
        case 'connected': this.players.set(id, type); break
        case 'left': this.players.delete(id); break
        case 'error':
          this.state = 'Error'
          this.publish(Object.hasOwn(messages, code) ? code : 'exited')
          return
        default: return
      }
      const phases = [...this.players.values()]
      this.state = phases.includes('connected') ? 'Connected' : phases.includes('connecting') ? 'Connecting' : this.listening ? 'Listening' : 'Starting'
      this.publish(type)
    })
    const finish = () => {
      clearTimeout(timeout)
      this.child = null
      this.players.clear()
      this.listening = false
      if (this.stopping) {
        this.state = 'Stopped'
        this.publish('stopped')
      } else if (this.state !== 'Error') {
        this.state = 'Error'
        this.publish('exited')
      }
    }
    this.exited = new Promise(resolve => {
      const done = () => {
        finish()
        resolve()
      }
      child.once('exit', done)
      child.on('error', error => {
        this.publishDetail(`Relay process error: ${error.message}`)
        if (!child.pid) done()
      })
    })
  }

  async stop () {
    const child = this.child
    if (!child) {
      this.state = 'Stopped'
      this.publish('stopped')
      return
    }
    this.stopping = true
    const timeout = setTimeout(() => child.kill(), 3000)
    try {
      if (child.connected) child.disconnect()
      await this.exited
    } finally {
      clearTimeout(timeout)
      this.stopping = false
    }
  }
}

module.exports = { ProxyManager }
