'use strict'

const theme = require('../core/theme')

function lerp (a, b, t) {
  return a + (b - a) * t
}

function movementActive (player) {
  return !!(player._flyFlying || player._cflyFlying || player._noclipFlying ||
    player._surfaceTpPhase === 'flying' ||
    (player._automineEnabled && (player._amPhase === 'flying' || player._amPhase === 'pickup')) ||
    (player._tpmineEnabled && player._tpminePhase === 'flying'))
}

function shouldSkipTickZero (player) {
  if (player._automineEnabled && (player._amPhase === 'flying' || player._amPhase === 'pickup')) return true
  if (player._tpmineEnabled && player._tpminePhase === 'flying') return true
  if (player._surfaceTpPhase === 'flying') return true
  return false
}

function refreshCflyAbilities (player) {
  if (!player._cflyFlying) return
  const rid = player._runtimeId || player._disablerRid
  if (!rid) return
  const speed = player._cflySpeed || 6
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
          teleport: false, invulnerable: false, flying: true, may_fly: true,
          instant_build: false, lightning: false, fly_speed: true, walk_speed: true,
          vertical_fly_speed: true,
          muted: false, world_builder: false, no_clip: false, privileged_builder: false
        },
        fly_speed: speed * 0.05,
        vertical_fly_speed: Math.min(1.0, speed * 0.17),
        walk_speed: 0.10000000149011612
      }]
    })
  } catch (_) {}
}

function refreshNoclipAbilities (player) {
  if (!player._noclipFlying) return
  const rid = player._runtimeId || player._disablerRid
  if (!rid) return
  const speed = player._noclipSpeed || 6
  const verticalN = player._noclipVerticalSpeed ?? 6
  const verticalFlySpeed = Math.max(0.05, Math.min(1.0, verticalN * 0.17))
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
          muted: true, world_builder: true, no_clip: true, privileged_builder: true,
          vertical_fly_speed: true
        },
        enabled: {
          build: true, mine: true, doors_and_switches: true, open_containers: true,
          attack_players: true, attack_mobs: true, operator_commands: false,
          teleport: false, invulnerable: false, flying: true, may_fly: true,
          instant_build: false, lightning: false, fly_speed: true, walk_speed: true,
          vertical_fly_speed: true,
          muted: false, world_builder: false, no_clip: true, privileged_builder: false
        },
        fly_speed: speed * 0.05,
        vertical_fly_speed: verticalFlySpeed,
        walk_speed: 0.10000000149011612
      }]
    })
  } catch (_) {}
}

module.exports = {
  name: 'LifeboatMode',
  description: 'Bypass new sm anticheat',
  autoEnable: true,

  onPlayer (player, relay) {
    player._disablerEnabled = true
    player._disablerMode = 'LBSM'
    player._isDead = false
    player._disablerAbilitiesTick = 0
    player._disablerWasFlying = false

    player.on('clientbound', (data, des) => {
      if (data.name === 'start_game' && data.params) {
        player._disablerRid = data.params.runtime_entity_id
      }

      if (data.name === 'entity_event' && data.params && data.params.event_id === 3) {
        player._isDead = true
        return
      }

      if (data.name === 'respawn') {
        player._disablerEnabled = false
        player._isDead = false
        setTimeout(() => { player._disablerEnabled = true }, 2000)
        return
      }

      if (player._isDead) return
      if (!player._disablerEnabled) return

      if (data.name === 'change_dimension' || data.name === 'set_player_game_type') {
        player._disablerEnabled = false
        setTimeout(() => { player._disablerEnabled = true }, 1000)
        return
      }

      if (movementActive(player)) {
        if (data.name === 'correct_player_movement' || data.name === 'move_player') {
          des.canceled = true
          return
        }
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
        const targetY = perc < 0.5 ? 0.02 : -0.02
        const currentY = data.params.position[1]
        data.params.position[1] = lerp(currentY, currentY + targetY, perc)
        data.params.on_ground = true
      }
    })

    player.on('serverbound', (data) => {
      if (player._isDead) return
      if (!player._disablerEnabled) return
      if (data.name !== 'player_auth_input') return

      if (shouldSkipTickZero(player)) return

      const mode = player._disablerMode
      if (mode === 'LBSM') {
        data.params.tick = 0n
      } else if (mode === 'LBSML') {
        const tick = Number(data.params.tick)
        const perc = (tick % 3) / 3.0
        const targetY = perc < 0.5 ? 0.02 : -0.02
        const currentY = data.params.position[1]
        data.params.position[1] = lerp(currentY, currentY + targetY, perc)
        data.params.delta[1] = -(1.0 / 3.0)
        if (tick % 3 === 0) data.params.input_data.start_jumping = true
        data.params.input_data.jumping = true
      }

      if (movementActive(player)) {
        player._disablerWasFlying = true
        player._disablerAbilitiesTick++
        if (player._noclipFlying) {
          refreshNoclipAbilities(player)
        } else if (player._cflyFlying && player._disablerAbilitiesTick % 2 === 0) {
          refreshCflyAbilities(player)
        }
      } else if (player._disablerWasFlying) {
        player._disablerWasFlying = false
        const rid = player._runtimeId || player._disablerRid
        if (rid) {
          try { player.queue('set_player_game_type', { gamemode: 'survival' }) } catch (_) {}
        }
      }
    })
  },

  onEnable (relay) {}
}