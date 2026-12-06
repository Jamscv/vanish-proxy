'use strict'

const { registerCommand, sendMessage } = require('./chat-commands')
const theme = require('../core/theme')
const { performance } = require('node:perf_hooks')

async function measureRelayConnection (player, now = () => performance.now()) {
  const upstream = player?.upstream
  if (!upstream || typeof upstream.ping !== 'function') {
    throw new Error('The destination connection is not ready for a ping measurement.')
  }

  const start = now()
  await upstream.ping()
  const roundTripMs = Math.max(0, Math.round(now() - start))
  const authenticated = typeof player.profile?.xuid === 'string' && /^[1-9]\d{0,19}$/.test(player.profile.xuid)
  const transport = upstream.options?.transport === 'nethernet' ? 'NetherNet' : 'RakNet'
  return { roundTripMs, authenticated, transport }
}

module.exports = {
  name: 'LifeboatMode',
  description: 'Read-only diagnostics for this authenticated relay session; does not change gameplay or anticheat behavior.',
  category: 'Network',
  measureRelayConnection,

  onEnable () {
    registerCommand('lifeboatmode', 'Measure the current relay destination connection', async player => {
      try {
        const result = await measureRelayConnection(player)
        const identity = result.authenticated ? 'Xbox identity present' : 'Xbox identity unavailable'
        sendMessage(player, theme.line('Relay diagnostics', `${result.roundTripMs} ms · ${result.transport} · ${identity}`))
      } catch (error) {
        sendMessage(player, theme.error(error.message))
      }
    }, { action: { type: 'enum', enumName: 'RelayDiagnostics', values: ['diagnose'] } })
  }
}
