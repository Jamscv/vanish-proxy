'use strict'

const { registerCommand, sendMessage } = require('./chat-commands')
const theme = require('../core/theme')
const { bindKaEntityTracking, isValidTarget, queueEntityAttack } = require('../core/infreach/ka-entities')

module.exports = {
  name: 'killaura',
  description: 'Regular Killaura',

  onPlayer (player, relay) {
    if (player._kaEnabled === undefined) player._kaEnabled = false
    player._kaRange = 5.0
    player._kaCps = 10
    player._kaLastAttack = 0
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
      if (!player._kaEnabled || !player.upstream || player._kaRid == null) return
      
      const now = Date.now()
      if (player._kaCps > 0 && now - player._kaLastAttack < (1000 / player._kaCps)) return

      let closest = null
      let minDist = player._kaRange

      for (const [rid, ent] of player._kaEntities) {
        const hit = isValidTarget(player, rid, ent, player._kaRid, player._kaRange)
        if (!hit) continue

        if (hit.dist < minDist) {
          minDist = hit.dist
          closest = { rid: hit.rid }
        }
      }

      if (!closest) return

      player._kaLastAttack = now

      try {
player.queue('animate', {
      action_id: 1,
      runtime_entity_id: BigInt(player._kaRid || player._lbreachRid || 1),
      rowing_time: 0
    })
      } catch (e) {}

      queueEntityAttack(player, closest.rid, player._kaPos || { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 })
    })
  },

  onEnable (relay) {
    registerCommand('killaura', 'attacks nearby entities', (player, args) => {
      const cmd = (args[0] || '').toLowerCase()
      if (cmd === 'range') {
        player._kaRange = Math.max(3, Math.min(10, parseFloat(args[1]) || 5.0))
        sendMsg(player, theme.line('Killaura', `Range: ${player._kaRange}`))
      } else if (cmd === 'cps') {
        player._kaCps = Math.max(1, parseInt(args[1]) || 10)
        sendMsg(player, theme.line('Killaura', `CPS: ${player._kaCps}`))
      } else {
        player._kaEnabled = !player._kaEnabled
        sendMsg(player, theme.toggle('Killaura', player._kaEnabled))
      }
    }, {
      action: {
        type: 'enum',
        enumName: 'KuraAction',
        values: ['range', 'cps'],
        optional: true
      },
      value: {
        type: 'float',
        optional: true
      }
    })
  }
}

function sendMsg (p, t) { 
  sendMessage(p, t)
}