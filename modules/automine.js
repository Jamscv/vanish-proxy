'use strict'

const path = require('path')
const fs = require('fs')
const nbt = require('prismarine-nbt')
const { registerCommand, sendMessage } = require('./chat-commands')
const theme = require('../core/theme')

let RUNTIME_ID_TO_NAME = null
try {
  RUNTIME_ID_TO_NAME = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'block-palette.json'), 'utf8'))
  if (!Array.isArray(RUNTIME_ID_TO_NAME)) RUNTIME_ID_TO_NAME = null
} catch (e) {}

const enumValues = []
if (Array.isArray(RUNTIME_ID_TO_NAME)) {
  for (let i = 0; i < RUNTIME_ID_TO_NAME.length; i++) {
    const entry = RUNTIME_ID_TO_NAME[i]
    let name = typeof entry === 'string' ? entry : (entry && entry.name)
    if (name) {
      if (name.startsWith('minecraft:')) name = name.split(':')[1]
      if (!enumValues.includes(name)) enumValues.push(name)
    }
  }
}

const ORE_NAMES = new Set([
  'minecraft:coal_ore', 'minecraft:iron_ore', 'minecraft:gold_ore', 'minecraft:diamond_ore',
  'minecraft:emerald_ore', 'minecraft:lapis_ore', 'minecraft:redstone_ore', 'minecraft:lit_redstone_ore',
  'minecraft:copper_ore', 'minecraft:deepslate_coal_ore', 'minecraft:deepslate_iron_ore',
  'minecraft:deepslate_gold_ore', 'minecraft:deepslate_diamond_ore', 'minecraft:deepslate_emerald_ore',
  'minecraft:deepslate_lapis_ore', 'minecraft:deepslate_redstone_ore', 'minecraft:lit_deepslate_redstone_ore',
  'minecraft:deepslate_copper_ore', 'minecraft:nether_gold_ore', 'minecraft:quartz_ore', 'minecraft:ancient_debris'
])

const LAVA_NAMES = new Set(['minecraft:lava', 'minecraft:flowing_lava', 'minecraft:bedrock', 'minecraft:gravel'])
const AIR_RUNTIME_ID = 13080
const TARGET_Y_OFFSET = 0.5
const RECENT_VISIT_WINDOW_MS = 1500
const MIN_TP_DISTANCE = 1.5
const MAX_PACKET_STEP = 3.0
const ARRIVE_DISTANCE = 0.1

const ACTION_MAP = {
  start_break: 1,
  stop_break: 2,
  crack_break: 5
}

function blockIdAt(x, y, z, player) {
  const k = `${x},${y},${z}`
  if (player._tpmineOreMap.has(k)) return 1
  if (player._tpmineLavaMap.has(k)) return 2
  return null
}

function lookAt(from, to) {
  const dx = to.x - from.x
  const dy = to.y - (from.y + 1.62)
  const dz = to.z - from.z
  const r = Math.sqrt(dx * dx + dz * dz)
  let yaw = Math.atan2(-dx, -dz) * (180 / Math.PI)
  let pitch = -Math.atan2(dy, r) * (180 / Math.PI)
  return { pitch, yaw }
}

function findBodyBlockTarget(eye, postTp, player) {
  const bx = Math.floor(eye.x)
  const bz = Math.floor(eye.z)

  // anchor to FEET instead of eye
  const baseY = Math.floor(eye.y - 1.62)

  const headY = baseY + 2
  const torsoY = baseY + 1
  const feetY = baseY

  const positions = [
    { x: bx, y: headY, z: bz },
    { x: bx, y: torsoY, z: bz },
    { x: bx, y: feetY, z: bz }
  ]

  for (const pos of positions) {
    const k = `${pos.x},${pos.y},${pos.z}`

    if (player._tpmineKnownAir.has(k)) continue
    if (player._tpminePendingBreaks.has(k)) continue

    const id = blockIdAt(pos.x, pos.y, pos.z, player)

    if (id !== null) {
      const dx = pos.x + 0.5 - eye.x
      const dy = pos.y + 0.5 - eye.y
      const dz = pos.z + 0.5 - eye.z

      return {
        x: pos.x,
        y: pos.y,
        z: pos.z,
        id,
        dist: Math.sqrt(dx * dx + dy * dy + dz * dz),
        body: true
      }
    }

    if (postTp) {
      const dx = pos.x + 0.5 - eye.x
      const dy = pos.y + 0.5 - eye.y
      const dz = pos.z + 0.5 - eye.z

      return {
        x: pos.x,
        y: pos.y,
        z: pos.z,
        id: null,
        dist: Math.sqrt(dx * dx + dy * dy + dz * dz),
        body: true,
        bodyUnknown: true
      }
    }
  }

  return null
}

function runHeadMiningTask(player, authParams) {
  const now = Date.now()
  if (!player._lastHeadCheck) player._lastHeadCheck = 0
  if (now - player._lastHeadCheck < 1000) return
  player._lastHeadCheck = now

  if (!player._headMiningState) player._headMiningState = { active: false, target: null }

  const target = findBodyBlockTarget(authParams.position, true, player)

  if (target && !player._headMiningState.active) {
    player._headMiningState.active = true
    player._headMiningState.target = target
    sendPlayerAction(player, 'start_break', { x: target.x, y: target.y, z: target.z }, 1)
    sendPlayerAction(player, 'crack_break', { x: target.x, y: target.y, z: target.z }, 1)
  } else if (target && player._headMiningState.active) {
    sendPlayerAction(player, 'crack_break', { x: target.x, y: target.y, z: target.z }, 1)
  } else if (!target && player._headMiningState.active) {
    const t = player._headMiningState.target
    sendPlayerAction(player, 'stop_break', { x: t.x, y: t.y, z: t.z }, 1)
    player._headMiningState.active = false
    player._headMiningState.target = null
  }
}

module.exports = {
  name: 'AutoMine',
  description: 'Automatically TP to and mine veins of filtered ores',

  onPlayer (player, relay) {
    if (player._tpmineEnabled === undefined) player._tpmineEnabled = false
    player._tpmineOreMap = new Map()
    player._tpmineFilter = null
    player._tpmineRid = null
    player._tpminePos = null
    player._tpmineLastVisited = null
    player._tpminePhase = 'idle'
    player._tpmineTarget = null
    player._tpmineLavaMap = new Map()
    player._automineVein = []
    player._miningState = {}
    player._waitStart = 0
    player._tpmineKnownAir = new Set()
    player._tpminePendingBreaks = new Map()
    if (player._tpmineMinVein === undefined) player._tpmineMinVein = 1

    player.on('clientbound', (data, des) => {
      if (data.name === 'start_game' && data.params) {
        player._tpmineRid = data.params.runtime_entity_id
        player._tpmineOreMap.clear()
        player._tpmineLavaMap.clear()
        player._tpmineKnownAir.clear()
        player._tpminePendingBreaks.clear()
        player._tpminePhase = 'idle'
        player._tpmineTarget = null
        return
      }
      if (data.name === 'change_dimension' || data.name === 'transfer') {
        player._tpmineOreMap.clear()
        player._tpmineLavaMap.clear()
        player._tpmineKnownAir.clear()
        player._tpminePendingBreaks.clear()
        player._tpminePhase = 'idle'
        player._tpmineTarget = null
        return
      }

      if (player._tpminePhase === 'flying') {
        if (data.name === 'move_player' || data.name === 'correct_player_movement') {
          if (data.name === 'move_player' && data.params?.position && player._tpminePos) {
            const p = data.params.position
            if (Math.abs(p.x - player._tpminePos.x) > 200 || Math.abs(p.y - player._tpminePos.y) > 200 || Math.abs(p.z - player._tpminePos.z) > 200) {
              player._tpminePhase = 'idle'
              player._tpmineTarget = null
              sendMsg(player, theme.toggle('AutoMine', false) + ' (server teleport)')
              return
            }
          }
          des.canceled = true
        }
      }

      if (data.name === 'update_block' && data.params) {
        const pos = data.params.position
        if (!pos) return
        const key = `${pos.x},${pos.y},${pos.z}`
        if (data.params.block_runtime_id === AIR_RUNTIME_ID) {
          player._tpmineOreMap.delete(key)
          player._tpmineLavaMap.delete(key)
          player._tpmineKnownAir.add(key)
        } else if (RUNTIME_ID_TO_NAME && RUNTIME_ID_TO_NAME[data.params.block_runtime_id]) {
          const entry = RUNTIME_ID_TO_NAME[data.params.block_runtime_id]
          const blockName = typeof entry === 'string' ? entry : entry.name
          if (blockName) {
            if (LAVA_NAMES.has(blockName)) {
              player._tpmineLavaMap.set(key, true)
              player._tpmineOreMap.delete(key)
            } else {
              player._tpmineLavaMap.delete(key)
            }
          }
        }
      }

      if (data.name === 'entity_event' && data.params && player._tpmineRid && player._tpmineEnabled) {
        if (data.params.event_id === 'death_smoke_cloud' && String(data.params.runtime_entity_id) === String(player._tpmineRid)) {
          player._tpmineEnabled = false
          player._tpminePhase = 'idle'
          player._tpmineTarget = null
          sendMsg(player, theme.toggle('AutoMine', false) + ' (death)')
        }
      }
      if (data.name === 'set_health' && data.params?.health <= 0 && player._tpmineEnabled) {
        player._tpmineEnabled = false
        player._tpminePhase = 'idle'
        player._tpmineTarget = null
        sendMsg(player, theme.toggle('AutoMine', false) + ' (death)')
      }
      if (data.name === 'respawn' && player._tpmineEnabled) {
        player._tpmineEnabled = false
        player._tpminePhase = 'idle'
        player._tpmineTarget = null
        sendMsg(player, theme.toggle('AutoMine', false) + ' (respawn)')
      }

      if (player._tpmineEnabled && data.name === 'level_chunk' && data.params) {
        try {
          const params = data.params
          if (params.payload && params.sub_chunk_count > 0) {
            const found = scanChunkForBlocks(params, player._tpmineFilter)
            for (const ore of found.ores) {
              const key = `${ore.x},${ore.y},${ore.z}`
              if (!player._tpmineOreMap.has(key)) {
                player._tpmineOreMap.set(key, ore)
                if (player._tpmineOreMap.size > 5000) player._tpmineOreMap.delete(player._tpmineOreMap.keys().next().value)
              }
            }
            for (const lavaKey of found.lava) {
              player._tpmineLavaMap.set(lavaKey, true)
              if (player._tpmineLavaMap.size > 10000) player._tpmineLavaMap.delete(player._tpmineLavaMap.keys().next().value)
            }
          }
        } catch (e) {}
      }
    })

    player.on('serverbound', (data) => {
      if (data.name !== 'player_auth_input' || !data.params?.position) return
      player._tpminePos = data.params.position

      runHeadMiningTask(player, data.params)

      if (!player._tpmineEnabled || !player._tpmineRid) return

      const now = Date.now()
      for (const [k, ts] of player._tpminePendingBreaks) {
        if (now - ts > 1000) {
          player._tpmineKnownAir.add(k)
          player._tpminePendingBreaks.delete(k)
        }
      }

      if (player._tpminePhase === 'waiting') {
        if (Date.now() - player._waitStart > 1500) {
          player._tpminePhase = 'idle'
        }
        return
      }

      if (player._tpminePhase === 'flying' && player._tpmineTarget) {
        stepFlight(player, data.params)
      } else if (player._tpminePhase === 'mining') {
        const block = player._automineVein[0]
        if (!block) {
          player._tpminePhase = 'waiting'
          player._waitStart = Date.now()
          return
        }

        const angles = lookAt(player._tpminePos, { x: block.x + 0.5, y: block.y + 0.5, z: block.z + 0.5 })
        data.params.pitch = angles.pitch
        data.params.yaw = angles.yaw
        data.params.head_yaw = angles.yaw

        const done = breakBlock(player, data.params, block, 1, player._miningState, 1000)
        if (done) {
          const key = `${block.x},${block.y},${block.z}`
          player._tpmineOreMap.delete(key)
          player._automineVein.shift()
          player._miningState = {}
        }
      } else if (player._tpminePhase === 'idle') {
        startTpToNearestOre(player, data.params)
      }
    })
  },

  onEnable (relay) {
    registerCommand('automine', 'Auto TP and mine ores (.automine on/off/filter/minvein/list/status/clear)', (player, args) => {
      const cmd = (args[0] || '').toLowerCase()
      if (cmd === 'on') {
        player._tpmineEnabled = true
        player._tpminePhase = 'idle'
        sendMsg(player, theme.toggle('AutoMine', true, '— automatic mining started' + (player._tpmineFilter ? ` (filter: ${player._tpmineFilter})` : '')))
      } else if (cmd === 'off') {
        player._tpmineEnabled = false
        player._tpminePhase = 'idle'
        player._tpmineTarget = null
        sendMsg(player, theme.toggle('AutoMine', false))
      } else if (cmd === 'filter') {
        const f = (args[1] || '').toLowerCase()
        if (!f || f === 'clear' || f === 'none') {
          player._tpmineFilter = null
          sendMsg(player, theme.line('AutoMine', 'filter cleared'))
        } else {
          player._tpmineFilter = f
          sendMsg(player, theme.line('AutoMine', `filter: §f${f}`))
        }
      } else if (cmd === 'minvein') {
        const v = parseInt(args[1])
        if (!isNaN(v) && v > 0) {
          player._tpmineMinVein = v
          sendMsg(player, theme.line('AutoMine', `min vein size: §f${v}`))
        } else {
          sendMsg(player, theme.line('AutoMine', '§cInvalid number'))
        }
      } else if (cmd === 'list') {
        showNearest(player, (args[1] || '').toLowerCase())
      } else if (cmd === 'status') {
        const counts = {}
        for (const ore of player._tpmineOreMap.values()) counts[ore.name] = (counts[ore.name] || 0) + 1
        const lines = [
          theme.line('AutoMine', `is ${theme.status(player._tpmineEnabled)}`),
          `${theme.accent}Phase: §f${player._tpminePhase}`,
          `${theme.accent}Filter: §f${player._tpmineFilter || '(none)'}`,
          `${theme.accent}Min Vein Size: §f${player._tpmineMinVein || 1}`,
          `${theme.accent}Tracked Blocks: §f${player._tpmineOreMap.size}`,
          `${theme.accent}Tracked Lava: §f${player._tpmineLavaMap.size}`
        ]
        for (const [n, c] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
          lines.push(`  ${theme.glow}${n.replace('minecraft:', '')}: §f${c}`)
        }
        sendMsg(player, lines.join('\n'))
      } else if (cmd === 'clear') {
        player._tpmineOreMap.clear()
        player._tpmineLavaMap.clear()
        player._tpmineKnownAir.clear()
        player._tpminePendingBreaks.clear()
        sendMsg(player, theme.line('AutoMine', 'ore and lava maps cleared'))
      } else {
        sendMsg(player, theme.line('AutoMine', '.automine on/off/filter <type>/minvein <size>/list [type]/status/clear'))
      }
    }, {
      action: { type: 'enum', values: ['on', 'off', 'filter', 'minvein', 'list', 'status', 'clear'], optional: false },
      block: { type: 'enum', values: enumValues, optional: true }
    })
  }
}

function startTpToNearestOre (player, authParams) {
  if (player._tpmineOreMap.size === 0) return
  const pos = authParams.position
  const filter = player._tpmineFilter
  const recent = player._tpmineLastVisited
  const now = Date.now()
  const minVeinSize = player._tpmineMinVein || 1

  let candidateOres = []
  for (const ore of player._tpmineOreMap.values()) {
    if (filter && !ore.name.includes(filter)) continue
    const dx = ore.x - pos.x, dy = ore.y - pos.y, dz = ore.z - pos.z
    const d = dx * dx + dy * dy + dz * dz
    if (d < MIN_TP_DISTANCE * MIN_TP_DISTANCE) continue
    candidateOres.push({ ore, d })
  }

  candidateOres.sort((a, b) => a.d - b.d)

  const visitedBlocks = new Set()
  const veins = []
  let scannedVeins = 0
  const MAX_VEIN_SCANS = 100

  for (const { ore } of candidateOres) {
    if (scannedVeins >= MAX_VEIN_SCANS) break
    const blockKey = `${ore.x},${ore.y},${ore.z}`
    if (visitedBlocks.has(blockKey)) continue

    const currentVein = []
    const queue = [ore]
    visitedBlocks.add(blockKey)

    while (queue.length > 0) {
      const current = queue.shift()
      currentVein.push(current)

      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            if (dx === 0 && dy === 0 && dz === 0) continue
            const nx = current.x + dx, ny = current.y + dy, nz = current.z + dz
            const nKey = `${nx},${ny},${nz}`
            
            if (visitedBlocks.has(nKey)) continue
            
            const neighbor = player._tpmineOreMap.get(nKey)
            if (neighbor) {
              if (filter && !neighbor.name.includes(filter)) continue
              visitedBlocks.add(nKey)
              queue.push(neighbor)
            }
          }
        }
      }
    }
    veins.push(currentVein)
    scannedVeins++
  }

  let bestVein = null
  let bestOreInVein = null
  let bestVeinSize = -1
  let bestDist = Infinity

  for (const vein of veins) {
    if (vein.length < minVeinSize) continue

    let cx = 0, cy = 0, cz = 0
    for (const v of vein) {
      cx += v.x
      cy += v.y
      cz += v.z
    }
    cx /= vein.length
    cy /= vein.length
    cz /= vein.length

    let closestSafeOreInVein = null
    let closestToCenter = Infinity
    let closestVeinDist = Infinity

    for (const ore of vein) {
      const key = `${ore.x},${ore.y},${ore.z}`
      if (recent && recent.key === key && now - recent.t < RECENT_VISIT_WINDOW_MS) continue

      const targetX = ore.x + 0.5
      const targetY = ore.y + TARGET_Y_OFFSET
      const targetZ = ore.z + 0.5

      const txFloor = Math.floor(targetX)
      const tyFloor = Math.floor(targetY)
      const tzFloor = Math.floor(targetZ)

      if (player._tpmineLavaMap.has(`${txFloor},${tyFloor},${tzFloor}`) || 
          player._tpmineLavaMap.has(`${txFloor},${tyFloor + 1},${tzFloor}`) ||
          player._tpmineLavaMap.has(`${txFloor},${tyFloor - 1},${tzFloor}`)) {
        continue
      }

      if (isLavaInPath(pos, { x: targetX, y: targetY, z: targetZ }, player._tpmineLavaMap)) {
        continue
      }

      const cdx = ore.x - cx, cdy = ore.y - cy, cdz = ore.z - cz
      const centerDist = cdx * cdx + cdy * cdy + cdz * cdz

      const dx = ore.x - pos.x, dy = ore.y - pos.y, dz = ore.z - pos.z
      const d = dx * dx + dy * dy + dz * dz
      if (d < closestVeinDist) closestVeinDist = d

      if (centerDist < closestToCenter) {
        closestToCenter = centerDist
        closestSafeOreInVein = ore
      }
    }

    if (!closestSafeOreInVein) continue

    if (vein.length > bestVeinSize) {
      bestVeinSize = vein.length
      bestDist = closestVeinDist
      bestOreInVein = closestSafeOreInVein
      bestVein = vein
    } else if (vein.length === bestVeinSize && closestVeinDist < bestDist) {
      bestDist = closestVeinDist
      bestOreInVein = closestSafeOreInVein
      bestVein = vein
    }
  }
  
  if (!bestOreInVein || !bestVein) {
    player._tpminePhase = 'waiting'
    player._waitStart = Date.now()
    return
  }

  bestVein = bestVein.filter(b => b.x !== bestOreInVein.x || b.y !== bestOreInVein.y || b.z !== bestOreInVein.z)
  bestVein.unshift(bestOreInVein)
  player._automineVein = bestVein
  
  player._tpmineTarget = { x: bestOreInVein.x + 0.5, y: bestOreInVein.y + TARGET_Y_OFFSET, z: bestOreInVein.z + 0.5 }
  player._tpminePhase = 'flying'
  player._tpmineLastVisited = { key: `${bestOreInVein.x},${bestOreInVein.y},${bestOreInVein.z}`, t: now }
  
  sendMsg(player, theme.line('AutoMine', `→ ${theme.glow}${bestOreInVein.name.replace('minecraft:', '')} ${theme.accent}(Vein Size: ${bestVeinSize}) @ §f${bestOreInVein.x}, ${bestOreInVein.y}, ${bestOreInVein.z}`))
}

function stepFlight (player, authParams) {
  const pos = authParams.position, dest = player._tpmineTarget
  if (!dest) return

  let currentX = pos.x
  let currentY = pos.y
  let currentZ = pos.z

  let lastTickValue = authParams.tick || 0n

  while (player._tpminePhase === 'flying') {
    const dx = dest.x - currentX
    const dy = dest.y - currentY
    const dz = dest.z - currentZ
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)

    if (dist < ARRIVE_DISTANCE) {
      currentX = dest.x
      currentY = dest.y
      currentZ = dest.z
      player._tpmineTarget = null
      player._tpminePhase = 'mining'
      player._miningState = {}
    } else {
      const step = Math.min(MAX_PACKET_STEP, dist)
      const ratio = step / dist
      currentX += dx * ratio
      currentY += dy * ratio
      currentZ += dz * ratio
    }

    lastTickValue++

    if (player._tpminePhase === 'flying') {
      const subPacket = {
        ...authParams,
        position: { x: currentX, y: currentY, z: currentZ },
        tick: BigInt(lastTickValue),
        delta: authParams.delta ? { x: 0, y: 0, z: 0 } : undefined
      }
      player.upstream.queue('player_auth_input', subPacket)
    }
  }

  authParams.position.x = currentX
  authParams.position.y = currentY
  authParams.position.z = currentZ
  authParams.tick = BigInt(lastTickValue)
  if (authParams.delta) {
    authParams.delta.x = 0
    authParams.delta.y = 0
    authParams.delta.z = 0
  }

  player.queue('move_player', { 
    runtime_id: Number(player._tpmineRid), 
    position: { x: currentX, y: currentY, z: currentZ }, 
    pitch: authParams.pitch || 0, 
    yaw: authParams.yaw || 0, 
    head_yaw: authParams.yaw || 0, 
    mode: 'teleport', 
    on_ground: false, 
    ridden_runtime_id: 0, 
    teleport: { cause: 'unknown', source_entity_type: 0 }, 
    tick: 0n 
  })
}

function breakBlock(player, authParams, target, face = 1, state, breakDuration = 1000) {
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
      runtime_entity_id: BigInt(player._tpmineRid || 1),
      action: actionId,
      position,
      result_position: { x: 0, y: 0, z: 0 },
      face
    })
  } catch (e) {}
}

function scanChunkForBlocks (params, filter) {
  const chunkX = params.x, chunkZ = params.z, subChunkCount = params.sub_chunk_count, payload = params.payload
  if (!payload || subChunkCount <= 0) return { ores: [], lava: [] }
  const ores = [], lava = []; let off = 0
  for (let sci = 0; sci < subChunkCount; sci++) {
    if (off >= payload.length) break
    const sub = parseSubChunk(payload, off)
    if (!sub) break
    off = sub.end
    const subY = sub.subY !== undefined ? sub.subY : (sci - 4)
    extractBlocksFromSub(sub, chunkX, chunkZ, subY, ores, lava, filter)
  }
  return { ores, lava }
}

function isLavaInPath (start, end, lavaMap) {
  const dx = end.x - start.x, dy = end.y - start.y, dz = end.z - start.z
  const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz))) * 2
  
  for (let i = 0; i <= steps; i++) {
    const r = steps === 0 ? 0 : i / steps
    const px = Math.floor(start.x + dx * r)
    const py = Math.floor(start.y + dy * r)
    const pz = Math.floor(start.z + dz * r)
    
    for (let xOff = -1; xOff <= 1; xOff++) {
      for (let yOff = -1; yOff <= 1; yOff++) {
        for (let zOff = -1; zOff <= 1; zOff++) {
          if (lavaMap.has(`${px + xOff},${py + yOff},${pz + zOff}`)) return true
        }
      }
    }
  }
  return false
}

function extractBlocksFromSub (sub, chunkX, chunkZ, subY, oresOut, lavaOut, filter) {
  const baseY = subY * 16
  for (let layerIdx = 0; layerIdx < sub.layers.length; layerIdx++) {
    const layer = sub.layers[layerIdx]
    if (!layer || layer.indices.length !== 4096 || layer.palette.length === 0) continue

    for (let i = 0; i < 4096; i++) {
      const block = layer.palette[layer.indices[i]]
      if (!block || !block.name) continue
      
      const lx = (i >> 8) & 0xF, lz = (i >> 4) & 0xF, ly = i & 0xF
      const worldX = chunkX * 16 + lx
      const worldY = baseY + ly
      const worldZ = chunkZ * 16 + lz

      let bName = block.name
      if (bName.startsWith('minecraft:')) bName = bName.split(':')[1]

      if (layerIdx === 0) {
        let isTarget = false
        if (filter) {
          if (bName === filter || block.name === filter || bName.includes(filter)) {
            isTarget = true
          }
        } else if (ORE_NAMES.has(block.name)) {
          isTarget = true
        }

        if (isTarget) {
          oresOut.push({ x: worldX, y: worldY, z: worldZ, name: block.name })
        }
      } 
      
      if (LAVA_NAMES.has(block.name)) {
        lavaOut.push(`${worldX},${worldY},${worldZ}`)
      }
    }
  }
}

function parseSubChunk (buf, off) {
  if (off >= buf.length) return null
  const version = buf.readUInt8(off++)
  let layerCount, subY
  if (version === 1) layerCount = 1
  else if (version === 8) {
    if (off >= buf.length) return null
    layerCount = buf.readUInt8(off++)
  } else if (version === 9) {
    if (off + 1 >= buf.length) return null
    layerCount = buf.readUInt8(off++)
    subY = buf.readInt8(off++)
  } else return null
  const layers = []
  for (let i = 0; i < layerCount; i++) {
    const layer = parseStorageLayer(buf, off)
    if (!layer) return null
    off = layer.end
    layers.push(layer)
  }
  return { version, subY, layers, end: off }
}

function parseStorageLayer (buf, off) {
  if (off >= buf.length) return null
  const flags = buf.readUInt8(off++)
  const bpb = flags >> 1
  const isRuntime = (flags & 1) === 1
  let indices
  if (bpb === 0) {
    indices = new Array(4096).fill(0)
  } else {
    const blocksPerWord = Math.floor(32 / bpb)
    const wordCount = Math.ceil(4096 / blocksPerWord)
    if (off + wordCount * 4 > buf.length) return null
    indices = new Array(4096)
    const mask = (1 << bpb) - 1
    let bi = 0
    for (let w = 0; w < wordCount; w++) {
      const word = buf.readUInt32LE(off)
      off += 4
      for (let b = 0; b < blocksPerWord && bi < 4096; b++) {
        indices[bi++] = (word >> (bpb * b)) & mask
      }
    }
  }
  let palSize
  if (isRuntime) {
    const v = readVarInt(buf, off)
    if (!v) return null
    palSize = v.value
    off = v.end
  } else {
    if (off + 4 > buf.length) return null
    palSize = buf.readInt32LE(off)
    off += 4
  }
  if (palSize < 0 || palSize > 4096) return null
  const palette = []
  for (let i = 0; i < palSize; i++) {
    if (isRuntime) {
      const v = readZigzagVarintChunk(buf, off)
      if (!v) return null
      const entry = (RUNTIME_ID_TO_NAME && v.value >= 0 && v.value < RUNTIME_ID_TO_NAME.length) ? RUNTIME_ID_TO_NAME[v.value] : null
      const name = entry ? (typeof entry === 'string' ? entry : entry.name) : null
      palette.push({ name: name || ('runtime:' + v.value) })
      off = v.end
    } else {
      const entry = readNbtCompound(buf, off)
      if (!entry) return null
      palette.push(entry.block)
      off = entry.end
    }
  }
  return { bpb, isRuntime, indices, palette, end: off }
}

function readVarInt (buf, off) {
  let value = 0, shift = 0, n = 0
  while (true) {
    if (off + n >= buf.length || n > 5) return null
    const byte = buf.readUInt8(off + n)
    n++
    value |= (byte & 0x7F) << shift
    shift += 7
    if ((byte & 0x80) === 0) break
  }
  return { value, end: off + n }
}

function readZigzagVarintChunk (buf, off) {
  const v = readVarInt(buf, off)
  if (!v) return null
  return { value: (v.value >>> 1) ^ -(v.value & 1), end: v.end }
}

function readNbtCompound (buf, off) {
  try {
    const proto = nbt.protos && nbt.protos.little
    if (!proto) return null
    const slice = buf.slice(off)
    const result = proto.parsePacketBuffer('nbt', slice)
    const consumed = result && result.metadata && result.metadata.size
    if (!consumed || consumed > slice.length) return null
    let blockName = 'unknown'
    try {
      const s = nbt.simplify(result.data)
      if (s && typeof s.name === 'string') blockName = s.name
    } catch (e) {
      const root = result.data && result.data.value
      if (root && root.name && typeof root.name.value === 'string') blockName = root.name.value
    }
    return { block: { name: blockName }, end: off + consumed }
  } catch (e) { return null }
}

function showNearest (player, filter) {
  if (player._tpmineOreMap.size === 0) {
    sendMsg(player, theme.error('No tracked blocks yet.'))
    return
  }
  const pos = player._tpminePos || { x: 0, y: 0, z: 0 }
  let entries = [...player._tpmineOreMap.values()]
  if (filter) entries = entries.filter(o => o.name.includes(filter))
  if (entries.length === 0) {
    sendMsg(player, theme.error(`No blocks matching "${filter}".`))
    return
  }
  entries = entries.map(o => ({ ...o, dist: Math.hypot(o.x - pos.x, o.y - pos.y, o.z - pos.z) })).sort((a, b) => a.dist - b.dist).slice(0, 15)
  const lines = [`${theme.heading('AutoMine Nearest')}${filter ? ` ${theme.accent}(${filter})` : ''}:`]
  for (const o of entries) lines.push(`  ${theme.glow}${o.name.replace('minecraft:', '')} ${theme.accent}@ §f${o.x}, ${o.y}, ${o.z} §8(${Math.floor(o.dist)}m)`)
  sendMsg(player, lines.join('\n'))
}

function sendMsg (p, t) {
  sendMessage(p, t)
}