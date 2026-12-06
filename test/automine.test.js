'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const automine = require('../modules/automine')

function playerWithOre (name) {
  const player = new EventEmitter()
  player.upstream = { packets: [], write (packet, params) { this.packets.push({ packet, params }) } }
  player._oreTracker = { map: new Map([['1,2,3', { x: 1, y: 2, z: 3, name }]]) }
  automine.bind(player)
  return player
}

test('AutoMine continues a matching manually initiated block break with serverbound protocol fields', async () => {
  const player = playerWithOre('minecraft:deepslate_diamond_ore')
  player._amTypes = { diamond: true }
  player._amEnabled = true
  player.emit('serverbound', {
    name: 'player_auth_input',
    params: {
      tick: 100,
      input_data: { block_action: true },
      block_action: [{ action: 'start_break', position: { x: 1, y: 2, z: 3 }, face: 1 }]
    }
  })

  await new Promise(resolve => setTimeout(resolve, 275))
  assert.equal(player.upstream.packets.length, 1)
  assert.equal(player.upstream.packets[0].packet, 'player_auth_input')
  assert.equal(player.upstream.packets[0].params.block_action[0].action, 'continue_break')
  assert.deepEqual(player.upstream.packets[0].params.block_action[0].position, { x: 1, y: 2, z: 3 })
  player.emit('close')
})

test('AutoMine does not continue a disabled ore filter and cancels on stop', async () => {
  const player = playerWithOre('minecraft:gold_ore')
  player._amEnabled = true
  player._amTypes = { diamond: true }
  player.emit('serverbound', {
    name: 'player_auth_input',
    params: { input_data: { block_action: true }, block_action: [{ action: 'start_break', position: { x: 1, y: 2, z: 3 }, face: 1 }] }
  })
  await new Promise(resolve => setTimeout(resolve, 275))
  assert.equal(player.upstream.packets.length, 0)

  player._amTypes.gold = true
  player.emit('serverbound', {
    name: 'player_auth_input',
    params: { input_data: { block_action: true }, block_action: [{ action: 'start_break', position: { x: 1, y: 2, z: 3 }, face: 1 }] }
  })
  player.emit('serverbound', {
    name: 'player_auth_input',
    params: { input_data: { block_action: true }, block_action: [{ action: 'stop_break', position: { x: 1, y: 2, z: 3 }, face: 1 }] }
  })
  await new Promise(resolve => setTimeout(resolve, 275))
  assert.equal(player.upstream.packets.length, 0)
  player.emit('close')
})
