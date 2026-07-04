'use strict'

const { registerCommand, sendMessage } = require('./chat-commands')
const theme = require('../core/theme')
const { usageCreativeFly } = require('../core/command-enums')

const DEFAULT_SPEED = 6
const DOUBLE_TAP_MS = 300

module.exports = {
  name: 'CreativeFly',
  description: 'Saber-style smooth fast fly',

  onPlayer (player, relay) {
    if (player._cflyEnabled === undefined) player._cflyEnabled = false
    if (player._cflySpeed === undefined) player._cflySpeed = DEFAULT_SPEED
    player._cflyFlying = false
    player._cflyLastJump = 0
    player._cflyWasJumping = false

    player.on('clientbound', (data) => {
      if (data.name === 'start_game' && data.params) {
        player._runtimeId = data.params.runtime_entity_id
      }
      if (data.name === 'entity_event' && data.params && player._cflyFlying) {
        if (data.params.event_id === 'death_smoke_cloud' &&
            String(data.params.runtime_entity_id) === String(player._runtimeId)) {
          stopFly(player, '(death)')
        }
      }
      if (data.name === 'set_health' && data.params?.health <= 0 && player._cflyFlying) {
        stopFly(player, '(death)')
      }
      if (data.name === 'respawn' && player._cflyFlying) stopFly(player, '(respawn)')
      if (data.name === 'change_dimension' && player._cflyFlying) stopFly(player, '(dimension)')
    })

    player.on('serverbound', (data) => {
      if (!player._cflyEnabled) return
      if (data.name !== 'player_auth_input' || !data.params || !player._runtimeId) return
      const flags = data.params.input_data
      if (!flags || typeof flags !== 'object') return

      const jumping = flags.jumping || flags.want_up || flags.jump_current_raw
      if (jumping && !player._cflyWasJumping) {
        const now = Date.now()
        if (now - player._cflyLastJump < DOUBLE_TAP_MS) {
          player._cflyFlying = !player._cflyFlying
          sendAbilities(player, player._cflyFlying)
          sendMessage(player, theme.toggle('CreativeFly', player._cflyFlying, player._cflyFlying ? 'Flying' : 'Landed'))
          player._cflyLastJump = 0
        } else {
          player._cflyLastJump = Date.now()
        }
      }
      player._cflyWasJumping = jumping
    })
  },

  onEnable (relay) {
    registerCommand('creativefly', 'A cheat that enables saber-style smooth fly', (player, args) => {
      const arg = (args[0] || '').toLowerCase()
      if (arg === 'on') {
        player._cflyEnabled = true
        player._cflyFlying = false
        sendMessage(player, theme.toggle('CreativeFly', true, '— double-tap jump to fly'))
      } else if (arg === 'off') {
        player._cflyEnabled = false
        if (player._cflyFlying) {
          player._cflyFlying = false
          sendAbilities(player, false)
        }
        sendMessage(player, theme.toggle('CreativeFly', false))
      } else if (arg === 'speed') {
        const val = parseFloat(args[1])
        if (isNaN(val) || val <= 0 || val > 10) {
          sendMessage(player, theme.error('creativefly speed <1-10>'))
          return
        }
        player._cflySpeed = val
        if (player._cflyFlying) sendAbilities(player, true)
        sendMessage(player, theme.line('CreativeFly', `speed ${val} → fly_speed ${(val * 0.05).toFixed(3)}`))
      } else {
        sendMessage(player, theme.line('CreativeFly', 'creativefly on/off/speed <1-10>'))
      }
    }, usageCreativeFly())
  }
}

function stopFly (player, reason) {
  player._cflyFlying = false
  sendAbilities(player, false)
  sendMessage(player, theme.toggle('CreativeFly', false) + ' ' + reason)
}

function sendAbilities (player, flying) {
  const rid = player._runtimeId
  if (!rid) return
  const flySpeed = flying ? (player._cflySpeed * 0.05) : 0.05
  const verticalFlySpeed = flying ? Math.min(1.0, player._cflySpeed * 0.17) : 0.05
  try {
    player.queue('update_abilities', {
      entity_unique_id: BigInt(rid),
      permission_level: 'member',
      command_permission: 'normal',
      abilities: [{
        type: 'base',
        allowed: {
          build: true, mine: true, doors_and_switches: true, open_containers: true,
          attack_players: true, attack_mobs: true, operator_commands: true,
          teleport: true, invulnerable: true, flying: true, may_fly: true,
          instant_build: true, lightning: true, fly_speed: true, walk_speed: true,
          muted: true, world_builder: true, no_clip: false, privileged_builder: true,
          vertical_fly_speed: true
        },
        enabled: {
          build: true, mine: true, doors_and_switches: true, open_containers: true,
          attack_players: true, attack_mobs: true, operator_commands: false,
          teleport: false, invulnerable: false, flying: flying, may_fly: true,
          instant_build: false, lightning: false, fly_speed: true, walk_speed: true,
          vertical_fly_speed: flying,
          muted: false, world_builder: false, no_clip: false, privileged_builder: false
        },
        fly_speed: flySpeed,
        vertical_fly_speed: verticalFlySpeed,
        walk_speed: 0.10000000149011612
      }]
    })
  } catch (_) {}
}