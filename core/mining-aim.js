'use strict'

/**
 * Bedrock / Orion-style block aim for mining — eye position to block center,
 * dominant-axis face pick (same math as utils/blockutil.js).
 */

const EYE_HEIGHT = 1.62

function blockCenter (block) {
  const x = typeof block.x === 'number' ? block.x : 0
  const y = typeof block.y === 'number' ? block.y : 0
  const z = typeof block.z === 'number' ? block.z : 0
  const intX = Number.isInteger(x) && x === Math.floor(x)
  const intY = Number.isInteger(y) && y === Math.floor(y)
  const intZ = Number.isInteger(z) && z === Math.floor(z)
  return {
    x: intX ? x + 0.5 : x,
    y: intY ? y + 0.5 : y,
    z: intZ ? z + 0.5 : z
  }
}

function lookAtBlock (playerPos, block) {
  const eyeY = playerPos.y + EYE_HEIGHT
  const center = blockCenter(block)
  const dx = center.x - playerPos.x
  const dy = center.y - eyeY
  const dz = center.z - playerPos.z
  const horiz = Math.sqrt(dx * dx + dz * dz)
  return {
    yaw: (Math.atan2(-dx, dz) * 180) / Math.PI,
    pitch: (Math.atan2(-dy, horiz) * 180) / Math.PI
  }
}

/** Bedrock BlockFace: 0=down, 1=up, 2=north, 3=south, 4=east, 5=west */
function pickBlockFace (playerPos, block) {
  const eye = { x: playerPos.x, y: playerPos.y + EYE_HEIGHT, z: playerPos.z }
  const center = blockCenter(block)
  const dx = eye.x - center.x
  const dy = eye.y - center.y
  const dz = eye.z - center.z
  const ax = Math.abs(dx)
  const ay = Math.abs(dy)
  const az = Math.abs(dz)
  if (ay >= ax && ay >= az) return dy > 0 ? 1 : 0
  if (az >= ax) return dz > 0 ? 3 : 2
  return dx > 0 ? 4 : 5
}

function applyMiningLook (authParams, playerPos, block) {
  if (!authParams || !playerPos || !block) return null
  const angles = lookAtBlock(playerPos, block)
  authParams.pitch = angles.pitch
  authParams.yaw = angles.yaw
  authParams.head_yaw = angles.yaw
  return angles
}

function queuePickaxeSwing (player) {
  const rid = player?._runtimeId || player?._amRid
  if (rid == null) return
  const pkt = {
    action_id: 'swing_arm',
    runtime_entity_id: BigInt(rid),
    data: 0,
    has_swing_source: false
  }
  try { player.queue('animate', pkt) } catch (e) {}
  try { if (player.upstream) player.upstream.queue('animate', pkt) } catch (e) {}
}

module.exports = {
  EYE_HEIGHT,
  blockCenter,
  lookAtBlock,
  pickBlockFace,
  applyMiningLook,
  queuePickaxeSwing
}