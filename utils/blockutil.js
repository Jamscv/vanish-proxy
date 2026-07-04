'use strict'

const ACTION_MAP = {
  start_break: 1,
  stop_break: 2,
  crack_break: 5
}

function breakBlock(player, authParams, target, face = 1, state, breakDuration = 1200) {
  if (!player || !authParams || !target || !state) return false

  const now = Date.now()
  const pos = { x: Math.floor(target.x), y: Math.floor(target.y), z: Math.floor(target.z) }
  let currentActions = []

  if (!state.startedAt) {
    state.startedAt = now
    state.stoppedSent = false

    currentActions = [
      { action: 'start_break', position: pos, face },
      { action: 'crack_break', position: pos, face }
    ]
  } else if (!state.stoppedSent && (now - state.startedAt) >= breakDuration) {
    state.stoppedSent = true

    currentActions = [
      { action: 'stop_break', position: pos, face },
      { action: 'crack_break', position: pos, face }
    ]
  } else {
    currentActions = [
      { action: 'crack_break', position: pos, face }
    ]
  }

  if (authParams.position) {
    const look = lookAt(authParams.position, pos)
    authParams.pitch = look.pitch
    authParams.yaw = look.yaw
    authParams.head_yaw = look.yaw
  }

  if (authParams.input_data && typeof authParams.input_data === 'object') {
    authParams.input_data.block_action = true
    authParams.input_data.block_breaking_delay_enabled = true
  }

  const existingActions = Array.isArray(authParams.block_action) ? authParams.block_action : []
  authParams.block_action = [...existingActions, ...currentActions]

  for (const act of currentActions) {
    sendPlayerAction(player, act.action, act.position, act.face)
  }

  return state.stoppedSent
}

function sendPlayerAction(player, actionName, position, face = 1) {
  const actionId = ACTION_MAP[actionName]
  if (actionId === undefined) return
  try {
    player.upstream.queue('player_action', {
      runtime_entity_id: BigInt(player._amRid || 1),
      action: actionId,
      position,
      result_position: { x: 0, y: 0, z: 0 },
      face
    })
  } catch (e) {}
}

function lookAt(playerPos, blockPos) {
  const eyeY = playerPos.y + 1.62
  const dx = (blockPos.x + 0.5) - playerPos.x
  const dy = (blockPos.y + 0.5) - eyeY
  const dz = (blockPos.z + 0.5) - playerPos.z
  const horiz = Math.sqrt(dx * dx + dz * dz)
  
  return {
    yaw: (Math.atan2(-dx, dz) * 180) / Math.PI,
    pitch: (Math.atan2(-dy, horiz) * 180) / Math.PI
  }
}

module.exports = { breakBlock }