'use strict'

const { registerCommand } = require('./chat-commands')
const { sendSystemChat } = require('../core/chat')
const theme = require('../core/theme')
const { instantFlight } = require('../core/instant-tp')

const ARRIVE_DISTANCE = 0.1
const TARGET_Y_OFFSET = 3.5
const RECENT_VISIT_WINDOW_MS = 1500
const MIN_TP_DISTANCE = 1.5
const CHEST_NAMES = ['Chest']
const CHEST_BUFFERS = CHEST_NAMES.map(name => ({ name, buf: Buffer.from(name, 'utf8') }))

function isInstantTpFlying (player) {
  return !!(
    player._surfaceTpPhase === 'flying' ||
    player._smscanPhase === 'flying' ||
    player._chestTpPhase === 'flying' ||
    player._tpminePhase === 'flying' ||
    player._camtpPhase === 'flying' ||
    player._playerTpPhase === 'flying' ||
    player._playerTpPhase === 'scanning' ||
    (player._amPhase && player._amPhase !== 'idle')
  )
}

function zeroEntityMotion (player) {
  const rid = player._runtimeId || player._smscanRid || player._surfaceTpRid ||
    player._chestTpRid || player._tpmineRid || player._kaRid
  if (rid == null) return
  try {
    player.queue('set_entity_motion', {
      runtime_entity_id: BigInt(rid),
      velocity: { x: 0, y: 0, z: 0 },
      tick: 0n
    })
  } catch (e) {}
}

function cancelOtherTpFlights (player, keep) {
  if (keep !== 'surface' && player._surfaceTpPhase === 'flying') {
    player._surfaceTpPhase = 'idle'
    player._surfaceTpTarget = null
  }
  if (keep !== 'smscan' && player._smscanPhase === 'flying') {
    player._smscanPhase = 'idle'
    player._smscanTarget = null
    player._smscanTimerState = {}
  }
  if (keep !== 'chest' && player._chestTpPhase === 'flying') {
    player._chestTpPhase = 'idle'
    player._chestTpTarget = null
  }
  if (keep !== 'tpmine' && player._tpminePhase === 'flying') {
    player._tpminePhase = 'idle'
    player._tpmineTarget = null
  }
  if (keep !== 'camtp' && (player._camtpPhase === 'flying' || player._camtpPhase === 'freecam')) {
    player._camtpPhase = 'off'
  }
  if (keep !== 'automine' && player._amPhase && player._amPhase !== 'idle') {
    player._amPhase = 'idle'
    player._amTarget = null
  }
}

function prepareInstantTp (player, keep) {
  cancelOtherTpFlights(player, keep)
  player._flyFlying = false
  player._cflyFlying = false
  player._noclipFlying = false
  player._flyLandGuardUntil = 0
  player._cflyLandGuardUntil = 0
  player._noclipLandGuardUntil = 0
  player._disablerWasFlying = false
  player._meteorauraGuardUntil = 0
  player._smscanActive = false
  player._scanning = false
  player._tpFlying = false
  player._reachActive = false
  zeroEntityMotion(player)
  stripFlyForTp(player)
}

function stripFlyForTp (player) {
  const rid = player._runtimeId || player._smscanRid || player._surfaceTpRid ||
    player._chestTpRid || player._tpmineRid || player._disablerRid
  if (!rid) return
  try {
    player.queue('update_abilities', {
      entity_unique_id: BigInt(rid),
      permission_level: 'member',
      command_permission: 'normal',
      abilities: [{
        type: 'base',
        allowed: {
          build: true, mine: true, doors_and_switches: true, open_containers: true,
          attack_players: true, attack_mobs: true, operator_commands: false,
          teleport: false, invulnerable: false, flying: false, may_fly: false,
          instant_build: false, lightning: false, fly_speed: false, walk_speed: true,
          muted: false, world_builder: false, no_clip: false, privileged_builder: false
        },
        enabled: {
          build: true, mine: true, doors_and_switches: true, open_containers: true,
          attack_players: true, attack_mobs: true, operator_commands: false,
          teleport: false, invulnerable: false, flying: false, may_fly: false,
          instant_build: false, lightning: false, fly_speed: false, walk_speed: true,
          muted: false, world_builder: false, no_clip: false, privileged_builder: false
        },
        fly_speed: 0.05000000074505806,
        vertical_fly_speed: 0.05000000074505806,
        walk_speed: 0.10000000149011612
      }]
    })
  } catch (e) {}
}

function scanChunkForChests(payload) {
  const results = []
  for (const { name, buf } of CHEST_BUFFERS) {
    let idx = 0
    while (idx < payload.length) {
      const pos = payload.indexOf(buf, idx)
      if (pos === -1) break
      const region = payload.slice(Math.max(0, pos - 100), Math.min(payload.length, pos + 300))
      const coords = extractXYZ(region)
      if (coords) results.push({ x: coords.x, y: coords.y, z: coords.z, name })
      idx = pos + buf.length
    }
  }
  return results
}

function extractXYZ(data) {
  let x = null, y = null, z = null
  for (let i = 0; i < data.length - 4; i++) {
    if (data[i] === 0x03 && i + 2 < data.length) {
      const nameLen = data[i + 1]
      if (nameLen === 1 && i + 3 <= data.length) {
        const nc = data[i + 2]
        const r = readZigzagVarint(data, i + 3)
        if (r.bytesRead > 0) {
          if (nc === 0x78 && x === null) x = r.value
          else if (nc === 0x79 && y === null) y = r.value
          else if (nc === 0x7A && z === null) z = r.value
        }
      }
    }
  }
  if (x !== null && y !== null && z !== null && Math.abs(x) < 30000000 && Math.abs(y) < 512 && Math.abs(z) < 30000000) return { x, y, z }
  return null
}

function readZigzagVarint(buf, offset) {
  let val = 0, shift = 0, n = 0
  while (true) {
    if (offset + n >= buf.length) return { value: 0, bytesRead: 0 }
    const b = buf[offset + n]; n++
    val |= (b & 0x7F) << shift; shift += 7
    if ((b & 0x80) === 0) break
    if (n > 5) return { value: 0, bytesRead: 0 }
  }
  return { value: (val >>> 1) ^ -(val & 1), bytesRead: n }
}

function interactWithChest(player, authParams, dest, blockRuntimeId) {
  const bx = Math.floor(dest.x)
  const by = Math.floor(dest.y - TARGET_Y_OFFSET)
  const bz = Math.floor(dest.z)

  // Generate a temporary window ID for this container session
  const fakeWindowId = 7 
  player._currentChestWindowId = fakeWindowId

  try {
    // 1. Send to Server (Updates server state & syncs items)
    const sendToServer = player.downstream?.queue 
      ? player.downstream.queue.bind(player.downstream) 
      : player.write.bind(player)

    sendToServer('inventory_transaction', {
      legacy_request_id: 0,
      legacy_transactions: [],
      transaction_type: 'item_use', 
      actions: [],
      transaction_data: {
        action_type: 'click_block', 
        block_pos: { x: bx, y: by, z: bz }, 
        face: 1, 
        hotbar_slot: authParams.hotbar_slot ?? 0,
        held_item: { 
          network_id: 0,
          count: 0,
          block_runtime_id: 0,
          extra: { has_nbt: false, can_place: [], can_destroy: [] }
        },
        player_pos: { x: authParams.position.x, y: authParams.position.y, z: authParams.position.z },
        click_pos: { x: 0.5, y: 0.5, z: 0.5 },
        block_runtime_id: blockRuntimeId // Must be valid for server validation
      }
    })

    // 2. Send to Client (Forces the chest GUI screen to open visually)
    const sendToClient = player.upstream?.queue 
      ? player.upstream.queue.bind(player.upstream) 
      : player.queue.bind(player)

    sendToClient('container_open', {
      window_id: fakeWindowId,
      window_type: 'container', // Maps to 0 (Chest/Container)
      coordinates: { x: bx, y: by, z: bz },
      runtime_entity_id: -1n // -1 indicates a block container, not an entity
    })

  } catch (e) {}
}
module.exports = {
  name: 'ChestTP',
  description: 'Auto TP to chests',

  onPlayer(player, relay) {
    if (player._chestTpEnabled === undefined) player._chestTpEnabled = false
    player._chestTpRid = null; player._chestTpPos = null
    player._chestTpChests = new Map(); player._chestTpVisited = new Set()
    player._chestTpLastVisited = null
    player._chestTpPhase = 'idle'; player._chestTpTarget = null
    player._chestTpFlyStart = 0
    player._chestTpDelayStart = 0
    player._chestTpInteracting = false

    player.on('clientbound', (data, des) => {
      if (data.name === 'start_game' && data.params) {
        player._chestTpRid = data.params.runtime_entity_id; player._chestTpChests.clear(); player._chestTpVisited.clear(); player._chestTpPhase = 'idle'; player._chestTpTarget = null; return
      }
      if (data.name === 'change_dimension' || data.name === 'transfer') {
        player._chestTpChests.clear(); player._chestTpVisited.clear(); player._chestTpPhase = 'idle'; player._chestTpTarget = null; return
      }
      
        if (data.name === 'container_open') {
  player._currentChestWindowId = data.params.window_id
}

     if (data.name === 'inventory_content') {
  const { window_id, input } = data.params

  // Verify the inventory contents match the currently open chest
  if (player._currentChestWindowId !== null && window_id === player._currentChestWindowId) {
    const contents = []

    if (Array.isArray(input)) {
      input.forEach((item, index) => {

        if (item && item.network_id !== 0 && item.count > 0) {
          contents.push(`  §dSlot ${index}: §fID ${item.network_id} §7(x${item.count})`)
        }
      })
    }

    // Output findings to the client player chat
  }
}
  

  
      if (data.name === 'container_close') {
        player._chestTpInteracting = false
      }
      if (player._chestTpPhase === 'flying') {
        if (data.name === 'move_player' || data.name === 'correct_player_movement') {
          if (data.name === 'move_player' && data.params?.position && player._chestTpPos) {
            const p = data.params.position
            if (Math.abs(p.x - player._chestTpPos.x) > 200 || Math.abs(p.y - player._chestTpPos.y) > 200 || Math.abs(p.z - player._chestTpPos.z) > 200) {
              player._chestTpPhase = 'idle'; player._chestTpTarget = null; return
            }
          }
          des.canceled = true
        }
      }
      if (player._chestTpEnabled && data.name === 'level_chunk' && data.params?.payload?.length > 10) {
        try {
          const found = scanChunkForChests(data.params.payload)
          for (const f of found) {
            const key = `${f.x},${f.y},${f.z}`
            if (!player._chestTpChests.has(key)) player._chestTpChests.set(key, f)
          }
          while (player._chestTpChests.size > 1000) player._chestTpChests.delete(player._chestTpChests.keys().next().value)
        } catch (e) {}
      }
    })

    player.on('serverbound', (data) => {
      if (data.name !== 'player_auth_input' || !data.params?.position) return
      player._chestTpPos = data.params.position
      if (!player._chestTpEnabled || !player._chestTpRid) return

      if (player._chestTpPhase === 'flying' || player._chestTpPhase === 'delayed') {
        if (player._chestTpVirtualTicks == null) player._chestTpVirtualTicks = data.params.ticks_alive || 0
        if (Math.abs(player._chestTpVirtualTicks - (data.params.ticks_alive || 0)) > 5000 && player._chestTpVirtualTicks < (data.params.ticks_alive || 0)) {
          player._chestTpVirtualTicks = data.params.ticks_alive || 0
        }
        player._chestTpVirtualTicks += 3
        data.params.ticks_alive = Math.floor(player._chestTpVirtualTicks)
        stepFlight(player, data.params)
        return
      }

      if (player._chestTpPhase === 'idle' && !player._chestTpInteracting) {
        startTpToNearestChest(player, data.params)
      }
    })
  },

  onEnable(relay) {
    registerCommand('chesttp', 'TP to chests', (player, args) => {
      const cmd = (args[0] || '').toLowerCase()
      if (cmd === 'on') { player._chestTpEnabled = true; sendMsg(player, theme.line('ChestTP', '§7enabled')) }
      else if (cmd === 'off') { cancelChestTp(player, theme.line('ChestTP', '§7disabled')) }
      else if (cmd === 'clear') { player._chestTpVisited.clear(); sendMsg(player, theme.line('ChestTP', '§7cleared')) }
      else if (cmd === 'list') { showNearest(player) }
      else if (cmd === 'status') { sendMsg(player, theme.line('ChestTP', `§7tracked §f${player._chestTpChests.size}`)) }
    }, {
      action: {
        type: 'enum',
        enumName: 'ChestTPAction',
        values: ['on', 'off', 'clear', 'list', 'status'],
        optional: true
      }
    })
  }
}

function startTpToNearestChest(player, authParams) {
  if (player._chestTpChests.size === 0) return
  const pos = authParams.position, now = Date.now(), recent = player._chestTpLastVisited
  let best = null, bestDist = Infinity
  for (const chest of player._chestTpChests.values()) {
    if (chest.y < 60) continue
    const key = `${chest.x},${chest.y},${chest.z}`
    if (player._chestTpVisited.has(key)) continue
    if (recent && recent.key === key && now - recent.t < RECENT_VISIT_WINDOW_MS) continue
    if (isDoubleChest(player._chestTpChests, chest)) continue
    const dx = chest.x - pos.x, dy = chest.y - pos.y, dz = chest.z - pos.z
    const d = dx * dx + dy * dy + dz * dz
    if (d < MIN_TP_DISTANCE * MIN_TP_DISTANCE) continue
    if (d < bestDist) { bestDist = d; best = chest }
  }
  if (!best) return
  const cx = Math.floor(best.x), cy = Math.floor(best.y), cz = Math.floor(best.z)
  player._chestTpTarget = { x: cx + 0.5, y: cy + TARGET_Y_OFFSET, z: cz + 0.5 }
  player._chestTpPhase = 'delayed'
  player._chestTpDelayStart = Date.now()
  const key = `${cx},${cy},${cz}`
  player._chestTpVisited.add(key); player._chestTpLastVisited = { key, t: now }
  sendMsg(player, theme.line('ChestTP', '§7teleporting in 3s...'))
}

function isDoubleChest(chests, c) {
  return chests.has(`${c.x + 1},${c.y},${c.z}`) ||
    chests.has(`${c.x - 1},${c.y},${c.z}`) ||
    chests.has(`${c.x},${c.y},${c.z + 1}`) ||
    chests.has(`${c.x},${c.y},${c.z - 1}`)
}

function stepFlight(player, authParams) {
  if (player._chestTpPhase === 'delayed') {
    if (Date.now() - player._chestTpDelayStart >= 3000) {
      prepareInstantTp(player, 'chest')
      player._chestTpPhase = 'flying'
      player._chestTpFlyStart = Date.now()
      const dest = player._chestTpTarget
      sendMsg(player, theme.line('ChestTP', `§7teleporting to §f${Math.floor(dest.x)}, ${Math.floor(dest.y)}, ${Math.floor(dest.z)}`))
    }
    return
  }
  const dest = player._chestTpTarget
  if (!dest) { player._chestTpPhase = 'idle'; return }
  if (player._chestTpFlyStart && Date.now() - player._chestTpFlyStart > 2000) {
    player._chestTpPhase = 'idle'; player._chestTpTarget = null
    player._chestTpInteracting = true
    return
  }
  const reached = instantFlight(player, authParams, dest, player._chestTpRid, { arriveDistance: ARRIVE_DISTANCE })
  if (reached) {
    interactWithChest(player, authParams, dest)
    player._chestTpPhase = 'idle'; player._chestTpTarget = null
    player._chestTpInteracting = true
  }
}

function teleportClient(player, authParams, dest, rid) {
  if (rid == null) return
  const p = { x: dest.x, y: dest.y, z: dest.z }
  player.upstream.queue('move_player', {
    runtime_id: Number(rid),
    position: { x: p.x, y: p.y + 0.1, z: p.z },
    pitch: authParams.pitch || 0,
    yaw: authParams.yaw || 0,
    head_yaw: authParams.yaw || 0,
    mode: 'teleport',
    on_ground: true,
    ridden_runtime_id: 0,
    teleport: { cause: 'unknown', source_entity_type: 0 },
    tick: 0
  })
  try { player.upstream.queue('player_auth_input', { ...authParams, position: p }) } catch (e) {}
  try { player.upstream.queue('player_auth_input', { ...authParams, position: { x: p.x, y: p.y + 0.1, z: p.z } }) } catch (e) {}
}

function cancelChestTp(player, msg) { player._chestTpEnabled = false; player._chestTpPhase = 'idle'; player._chestTpTarget = null; if (msg) sendMsg(player, msg) }

function showNearest(player) {
  if (player._chestTpChests.size === 0) { sendMsg(player, theme.error('No chests tracked.')); return }
  const pos = player._chestTpPos || { x: 0, y: 0, z: 0 }
  const sorted = [...player._chestTpChests.values()].map(c => ({ ...c, dist: Math.hypot(c.x - pos.x, c.y - pos.y, c.z - pos.z) })).sort((a, b) => a.dist - b.dist).slice(0, 15)
  const lines = [theme.heading('ChestTP Nearest:')]
  for (const c of sorted) {
    const visited = player._chestTpVisited.has(`${c.x},${c.y},${c.z}`) ? ' (visited)' : ''
    lines.push(`  ${c.name} @ ${c.x}, ${c.y}, ${c.z} (${Math.floor(c.dist)}m)${visited}`)
  }
  sendMsg(player, lines.join('\n'))
}

function sendMsg (p, t) { sendSystemChat(p, t) }