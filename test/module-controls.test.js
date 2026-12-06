'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { controls, stateFor, apply } = require('../core/module-controls')

test('only registered real module controls can mutate a player', () => {
  const player = { _kaEnabled: false, _kaRange: 5 }
  const commands = []
  const run = (name, args) => { commands.push([name, args]); if (name === 'killaura') player._kaEnabled = !player._kaEnabled }
  apply(player, 'killaura', 'enabled', true, run)
  assert.equal(stateFor(player).killaura.enabled, true)
  assert.deepEqual(commands, [['killaura', []]])
  assert.throws(() => apply(player, 'blocktp', 'enabled', true, run), /Invalid module state/)
  assert.throws(() => apply(player, 'killaura', 'range', 11, run), /Invalid/)
  assert.equal(controls.killaura.settings[0].min, 3)
})

test('reports active modules from the existing Arraylist flags', () => {
  const state = stateFor({ _flyEnabled: true, _arraylistEnabled: true, _aimbotEnabled: true, _blockTpTarget: 'minecraft:stone' })
  assert.equal(state.fly.enabled, true)
  assert.equal(state.arraylist.enabled, true)
  assert.equal(state.aimbot.enabled, true)
  assert.equal(state.blocktp.enabled, true)
  const names = require('../modules/arraylist').activeModuleNames({ _aimbotEnabled: true, _blockTpTarget: 'minecraft:stone', _tpEnabled: true, _triggerbotEnabled: true })
  assert.deepEqual(names, ['Aimbot', 'BlockTp', 'tpaura'])
})

test('actions validate arguments and never become switches', () => {
  const player = { _surfaceTpY: 90, _kaPos: { x: 0, y: 70, z: 0 } }
  const commands = []
  const run = (name, args) => commands.push([name, args])
  apply(player, 'tp', 'action', { id: 'execute', fields: { x: 1.5, y: 70, z: -2.25 } }, run)
  apply(player, 'blocktp', 'action', { id: 'execute', fields: { block: 'minecraft:diamond_ore' } }, run)
  apply(player, 'blocktp', 'action', { id: 'cancel', fields: {} }, run)
  apply(player, 'config', 'action', { id: 'save', fields: {} }, run)
  apply(player, 'lifeboatmode', 'action', { id: 'diagnose', fields: {} }, run)
  assert.deepEqual(commands, [
    ['tp', ['1.5', '70', '-2.25']], ['blocktp', ['minecraft:diamond_ore']],
    ['blocktp', ['off']], ['config', ['save']], ['lifeboatmode', ['diagnose']]
  ])
  assert.throws(() => apply(player, 'tp', 'action', { id: 'execute', fields: { x: NaN, y: 70, z: 0 } }, run), /Invalid/)
  assert.throws(() => apply(player, 'tp', 'action', { id: 'execute', fields: { x: 500, y: 70, z: 0 } }, run), /256 blocks/)
  assert.throws(() => apply(player, 'blocktp', 'action', { id: 'execute', fields: { block: '../bad' } }, run), /Invalid/)
  assert.throws(() => apply(player, 'config', 'enabled', true, run), /Invalid/)
})

test('boolean and stepped settings use existing commands', () => {
  const player = { _seTracersEnabled: false, _kaRange: 5 }
  const commands = []
  const run = (name, args) => { commands.push([name, args]); if (name === 'storageesp') player._seTracersEnabled = true }
  apply(player, 'storageesp', 'tracers', true, run)
  apply(player, 'killaura', 'range', 5.5, run)
  assert.deepEqual(commands, [['storageesp', ['tracers', 'on']], ['killaura', ['range', '5.5']]])
  assert.throws(() => apply(player, 'killaura', 'range', 5.25, run), /Invalid/)
  assert.throws(() => apply(player, 'storageesp', 'tracers', 'yes', run), /Invalid/)
})

test('ore and storage type selectors use only types exported by their real modules', () => {
  const player = { _oeTypes: { diamond: true }, _seTypes: { chest: true }, _oeFilter: null }
  const commands = []
  const run = (name, args) => commands.push([name, args])
  apply(player, 'oreesp', 'types', { id: 'diamond', enabled: false }, run)
  apply(player, 'storageesp', 'types', { id: 'chest', enabled: false }, run)
  apply(player, 'oreesp', 'filter', 'diamond', run)
  apply(player, 'oreesp', 'filter', '', run)
  assert.deepEqual(commands, [
    ['oreesp', ['diamond', 'off']], ['storageesp', ['chest', 'off']],
    ['oreesp', ['filter', 'diamond']], ['oreesp', ['filter', 'clear']]
  ])
  assert.throws(() => apply(player, 'oreesp', 'types', { id: 'fake', enabled: true }, run), /Invalid/)
  assert.throws(() => apply(player, 'oreesp', 'filter', '../bad', run), /Invalid/)
})

test('inventory includes archived definitions without exposing player fields', () => {
  const modules = require('../modules/loader').discoverModules()
  assert.equal(modules.length, 25)
  assert.deepEqual(Object.fromEntries(['switch', 'action', 'service', 'client'].map(kind =>
    [kind, modules.filter(module => module.kind === kind).length])),
  { switch: 14, action: 4, service: 4, client: 3 })
  const automine = modules.find(module => module.id === 'automine')
  assert.equal(automine.available, false)
  assert.deepEqual(automine.settings.map(({ id, default: value }) => [id, value]), [
    ['filter', 'iron'], ['minVein', 1], ['pickup', true]
  ])
  assert.equal(modules.find(module => module.id === 'lifeboatmode').available, true)
  assert.equal(modules.find(module => module.id === 'lifeboatmode').kind, 'action')
  assert.equal(modules.find(module => module.id === 'tp').available, true)
  assert.equal(modules.find(module => module.id === 'config').kind, 'service')
  assert.equal(modules.find(module => module.id === 'oreesp').settings.find(setting => setting.id === 'types').options.length, 10)
  assert.equal(modules.find(module => module.id === 'storageesp').settings.find(setting => setting.id === 'types').options.length, 13)
  assert.equal(JSON.stringify(modules).includes('_aimbotEnabled'), false)
})
