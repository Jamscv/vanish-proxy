'use strict'

const { registerCommand, sendMessage } = require('./chat-commands')
const theme = require('../core/theme')

// Repeats only a break action initiated by the player. The destination still
// validates reach, tool, block hardness, permissions and the final result.
function bind (player) {
  if (player._automineBound) return
  player._automineBound = true
  player._amEnabled = player._amEnabled === true
  player.on('serverbound', data => {
    if (data.name !== 'player_auth_input' || !player._amEnabled) return
    const actions = data.params?.input_data?.block_action
    if (!Array.isArray(actions) || !actions.length) return
    const start = actions.find(action => Array.isArray(action) && action[0] === 0)
    if (!start) return
    const upstream = player.upstream
    if (!upstream?.queue) return
    clearTimeout(player._amRepeat)
    player._amRepeat = setTimeout(() => {
      if (player._amEnabled && player.upstream === upstream) {
        upstream.queue('player_auth_input', {
          ...data.params,
          input_data: { ...data.params.input_data, block_action: [start.slice()] }
        })
      }
    }, 250)
  })
  player.once('close', () => clearTimeout(player._amRepeat))
}

function setEnabled (player, enabled) {
  player._amEnabled = enabled
  if (!enabled) clearTimeout(player._amRepeat)
}

module.exports = {
  name: 'AutoMine',
  description: 'Repeats the player’s current standard block break action; the server validates mining.',
  category: 'World',
  onPlayer (player) { bind(player) },
  onEnable () {
    registerCommand('automine', 'Toggle standard mining action repetition', (player, args) => {
      const value = (args[0] || '').toLowerCase()
      if (value !== 'on' && value !== 'off') return sendMessage(player, theme.line('AutoMine', 'use .automine on/off'))
      setEnabled(player, value === 'on')
      sendMessage(player, theme.toggle('AutoMine', player._amEnabled))
    })
  },
  setEnabled,
  bind
}
