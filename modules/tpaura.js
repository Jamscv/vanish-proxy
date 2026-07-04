'use strict'

const { registerCommand, sendMessage } = require('./chat-commands')
const theme = require('../core/theme')
const { bindKaEntityTracking, queueEntityAttack } = require('../core/infreach/ka-entities')

module.exports = {
  name: 'tpaura',
  description: 'Teleports to entities and attacks them',

  onPlayer (player) {
    if (player._tpEnabled === undefined) player._tpEnabled = false
    
    player._tpReach = 5.0
    player._tpMobs = false
    player._tpMinCps = 5
    player._tpMaxCps = 10
    player._tpDelay = 0
    player._tpAttackDelay = 0
    player._tpDistance = 1.0
    player._tpMoveSpeed = 1.0
    player._tpMode = 0
    player._tpYOffset = 0.0
    player._tpUpAndDown = false
    player._tpUpDownSpeed = 0.1
    player._tpUpDownRange = 1.0
    player._tpRotMode = 0
    player._tpAttackMode = 0
    player._tpThroughWalls = false

    player._tpLastAttack = 0
    player._tpLastRealAttack = 0
    player._tpLastTeleport = 0
    player._tpUpDownOffset = 0.0
    player._tpUpDownGoingUp = true
    player._tpSwitchIndex = 0
    player._tpCircleIndex = 0
    player._tpCornerIndex = 0
    player._kaRid = null

    if (!player._kaEntities) player._kaEntities = new Map()
    bindKaEntityTracking(player)

    player.on('clientbound', (data) => {
      if (data.name === 'start_game' && data.params) {
        player._kaRid = data.params.runtime_entity_id
      }
    })

    player.on('serverbound', (data) => {
      if (data.name !== 'player_auth_input') return
      if (!player._tpEnabled || !player.upstream || player._kaRid == null) return

      const pos = data.params?.position || player._kaPos
      if (!pos) return

      const now = Date.now()
      const entities = player._kaEntities
      const targetList = []

      for (const [rid, ent] of entities) {
        if (rid === player._kaRid) continue
        if (!player._tpMobs && ent.type !== 'player') continue

        const dx = ent.x - pos.x
        const dy = ent.y - pos.y
        const dz = ent.z - pos.z
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)

        if (dist <= player._tpReach) {
          targetList.push({ rid, ent, dist })
        }
      }

      if (targetList.length === 0) return

      targetList.sort((a, b) => a.dist - b.dist)
      const mainTarget = targetList[0].ent
      const targetPos = { x: mainTarget.x, y: mainTarget.y, z: mainTarget.z }

      if (now - player._tpLastTeleport >= (player._tpDelay * 50)) {
        const newPos = { x: targetPos.x, y: targetPos.y, z: targetPos.z }
        const dist = player._tpDistance
        const randX = (Math.random() * 2 - 1)
        const randZ = (Math.random() * 2 - 1)

        if (player._tpMode === 0) {
          player._tpCornerIndex = (player._tpCornerIndex + 1) % 4
          const xOffset = (player._tpCornerIndex === 0 || player._tpCornerIndex === 2) ? dist : -dist
          const zOffset = (player._tpCornerIndex === 0 || player._tpCornerIndex === 1) ? dist : -dist
          newPos.x += xOffset + randX
          newPos.z += zOffset + randZ
        } else if (player._tpMode === 1) {
          const angle = player._tpCircleIndex++ * 45.0
          if (player._tpCircleIndex >= 8) player._tpCircleIndex = 0
          const rad = angle * (Math.PI / 180.0)
          newPos.x += Math.cos(rad) * dist + randX
          newPos.z += Math.sin(rad) * dist + randZ
        } else if (player._tpMode === 2) {
          newPos.x += (Math.random() * 2 - 1) * dist
          newPos.z += (Math.random() * 2 - 1) * dist
        } else if (player._tpMode === 3) {
          const yawRad = (mainTarget.yaw || 0) * (Math.PI / 180.0)
          newPos.x -= Math.sin(yawRad) * dist
          newPos.z += Math.cos(yawRad) * dist
        }

        if (player._tpUpAndDown) {
          if (player._tpUpDownGoingUp) {
            player._tpUpDownOffset += player._tpUpDownSpeed
            if (player._tpUpDownOffset >= player._tpUpDownRange) player._tpUpDownGoingUp = false
          } else {
            player._tpUpDownOffset -= player._tpUpDownSpeed
            if (player._tpUpDownOffset <= -player._tpUpDownRange) player._tpUpDownGoingUp = true
          }
          newPos.y += player._tpUpDownOffset
        } else {
          newPos.y += player._tpYOffset
        }

        const dX = newPos.x - pos.x
        const dY = newPos.y - pos.y
        const dZ = newPos.z - pos.z
        const distToTarget = Math.sqrt(dX * dX + dY * dY + dZ * dZ)

        let vx = 0, vy = 0, vz = 0
        if (distToTarget > 0.001) {
          const moveDist = Math.min(player._tpMoveSpeed, distToTarget)
          const scale = moveDist / distToTarget
          vx = dX * scale
          vy = dY * scale
          vz = dZ * scale
        }

        player.queue('set_entity_motion', {
          runtime_entity_id: BigInt(player._kaRid),
          velocity: { x: vx, y: vy, z: vz },
          tick: 0n
        })

        player._tpLastTeleport = now
      }

      if (now - player._tpLastAttack >= (player._tpAttackDelay * 50)) {
        let cpsPass = false
        if (player._tpMinCps === 0 && player._tpMaxCps === 0) {
          cpsPass = true
        } else {
          const cps = Math.max(1, Math.floor(Math.random() * (player._tpMaxCps - player._tpMinCps + 1)) + player._tpMinCps)
          if (now - player._tpLastRealAttack >= (1000 / cps)) {
            player._tpLastRealAttack = now
            cpsPass = true
          }
        }

        if (cpsPass) {
          if (player._tpAttackMode === 1) {
            for (const t of targetList) {
              queueEntityAttack(player, t.rid, pos, { x: t.ent.x, y: t.ent.y, z: t.ent.z })
              try { player.queue('animate', { action_id: 1, runtime_entity_id: BigInt(player._kaRid), rowing_time: 0 }) } catch (e) {}
            }
          } else {
            let target = targetList[0]
            if (player._tpAttackMode === 2) {
              if (player._tpSwitchIndex >= targetList.length) player._tpSwitchIndex = 0
              target = targetList[player._tpSwitchIndex++]
            }
            queueEntityAttack(player, target.rid, pos, { x: target.ent.x, y: target.ent.y, z: target.ent.z })
            try { player.queue('animate', { action_id: 1, runtime_entity_id: BigInt(player._kaRid), rowing_time: 0 }) } catch (e) {}
          }
          player._tpLastAttack = now
        }
      }

      if (player._tpRotMode !== 0) {
        let yaw = Math.atan2(mainTarget.z - pos.z, mainTarget.x - pos.x) * (180 / Math.PI) - 90
        let pitch = -Math.atan2(mainTarget.y - pos.y, Math.sqrt(Math.pow(mainTarget.x - pos.x, 2) + Math.pow(mainTarget.z - pos.z, 2))) * (180 / Math.PI)

        if (player._tpRotMode === 2) {
          yaw += (Math.random() * 6 - 3)
          pitch += (Math.random() * 4 - 2)
          pitch = Math.max(-89, Math.min(89, pitch))
        }

        data.params.pitch = pitch
        data.params.yaw = yaw
        data.params.head_yaw = yaw
      }
    })
  },

  onEnable () {
    registerCommand('tpaura', 'Teleports to entities and attacks them', (player, args) => {
      const cmd = (args[0] || '').toLowerCase()
      const val = args[1]
      
      switch (cmd) {
        case 'reach': player._tpReach = parseFloat(val) || 5.0; break
        case 'mobs': player._tpMobs = (val === 'true' || val === '1'); break
        case 'mincps': player._tpMinCps = parseInt(val) || 5; break
        case 'maxcps': player._tpMaxCps = parseInt(val) || 10; break
        case 'tpdelay': player._tpDelay = parseInt(val) || 0; break
        case 'attackdelay': player._tpAttackDelay = parseInt(val) || 0; break
        case 'tpdistance': player._tpDistance = parseFloat(val) || 1.0; break
        case 'tpmovespeed': player._tpMoveSpeed = parseFloat(val) || 1.0; break
        case 'tpmode': player._tpMode = parseInt(val) || 0; break
        case 'tpyoffset': player._tpYOffset = parseFloat(val) || 0.0; break
        case 'upanddown': player._tpUpAndDown = (val === 'true' || val === '1'); break
        case 'updownspeed': player._tpUpDownSpeed = parseFloat(val) || 0.1; break
        case 'updownrange': player._tpUpDownRange = parseFloat(val) || 1.0; break
        case 'rotmode': player._tpRotMode = parseInt(val) || 0; break
        case 'attackmode': player._tpAttackMode = parseInt(val) || 0; break
        case 'throughwalls': player._tpThroughWalls = (val === 'true' || val === '1'); break
        default:
          player._tpEnabled = !player._tpEnabled
          sendMessage(player, theme.toggle('TPAura', player._tpEnabled))
          return
      }
      sendMessage(player, theme.line('TPAura', `Set ${cmd} to ${val}`))
    }, {
      action: {
        type: 'enum',
        enumName: 'TPAuraAction',
        values: [
          'reach', 'mobs', 'mincps', 'maxcps', 'tpdelay', 'attackdelay',
          'tpdistance', 'tpmovespeed', 'tpmode', 'tpyoffset', 'upanddown',
          'updownspeed', 'updownrange', 'rotmode', 'attackmode', 'throughwalls'
        ],
        optional: true
      },
      value: {
        type: 'string',
        optional: true
      }
    })
  }
}

function sendMsg (p, t) {
  p.queue('text', { type: 'system', needs_translation: false, category: 0, message: t, xuid: '', platform_chat_id: '', has_filtered_message: false })
}