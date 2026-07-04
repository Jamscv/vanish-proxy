'use strict'

const theme = require('../core/theme')

function lerp(a, b, t) {
  return a + (b - a) * t
}

module.exports = {
  name: 'Disabler',
  description: 'Bypass new sm anticheat',
  autoEnable: true,

  onPlayer(player, relay) {
    player._disablerEnabled = true
    player._disablerMode = 'LBSM'
    player._isDead = false

    player.on('serverbound', (data, des) => {
      if (player._isDead) return
      if (!player._disablerEnabled) return
      if (data.name !== 'player_auth_input') return

      const mode = player._disablerMode
      if (mode === 'LBSM') {
        data.params.tick = 0n
      } else if (mode === 'LBSML') {
        const tick = Number(data.params.tick)
        const perc = (tick % 3) / 3.0
        let targetY = perc < 0.5 ? 0.02 : -0.02
        const currentY = data.params.position[1]
        data.params.position[1] = lerp(currentY, currentY + targetY, perc)
        data.params.delta[1] = -(1.0 / 3.0)
        if (tick % 3 === 0) data.params.input_data.start_jumping = true
        data.params.input_data.jumping = true
      }
    })

    player.on('clientbound', (data, des) => {
      if (data.name === 'entity_event' && data.params && data.params.event_id === 3) {
        player._isDead = true
        return
      }

      if (data.name === 'respawn') {
        player._disablerEnabled = false
        player._isDead = false
        setTimeout(() => {
          player._disablerEnabled = true
        }, 2000)
        return
      }

      if (player._isDead) return
      if (!player._disablerEnabled) return

      if (data.name === 'change_dimension' || data.name === 'set_player_game_type') {
        player._disablerEnabled = false
        setTimeout(() => {
          player._disablerEnabled = true
        }, 1000)
        return
      }

      if (data.name !== 'move_player') return
      
      const mode = player._disablerMode
      if (mode === 'LBSM') {
        if (data.params.runtime_id !== 0n && data.params.runtime_id !== 0) {
          player._lastValidRuntimeId = data.params.runtime_id
        }
        data.params.runtime_id = 0n
      } else if (mode === 'LBSML') {
        const tick = player._inputCount || 0
        const perc = (tick % 3) / 3.0
        let targetY = perc < 0.5 ? 0.02 : -0.02
        const currentY = data.params.position[1]
        data.params.position[1] = lerp(currentY, currentY + targetY, perc)
        data.params.on_ground = true
      }
    })
  },

  onEnable(relay) {}
}