'use strict'

/**
 * Shared command autocomplete enums (boost-style soft_enum + Block icons).
 */

const fs = require('fs')
const path = require('path')

const TOGGLE = ['on', 'off']

const ORE_BLOCK_IDS = [
  'minecraft:coal_ore', 'minecraft:iron_ore', 'minecraft:gold_ore', 'minecraft:diamond_ore',
  'minecraft:emerald_ore', 'minecraft:lapis_ore', 'minecraft:redstone_ore', 'minecraft:lit_redstone_ore',
  'minecraft:copper_ore', 'minecraft:deepslate_coal_ore', 'minecraft:deepslate_iron_ore',
  'minecraft:deepslate_gold_ore', 'minecraft:deepslate_diamond_ore', 'minecraft:deepslate_emerald_ore',
  'minecraft:deepslate_lapis_ore', 'minecraft:deepslate_redstone_ore', 'minecraft:lit_deepslate_redstone_ore',
  'minecraft:deepslate_copper_ore', 'minecraft:nether_gold_ore', 'minecraft:quartz_ore', 'minecraft:ancient_debris'
]

const ORE_SHORT_NAMES = [
  'coal_ore', 'iron_ore', 'gold_ore', 'diamond_ore', 'emerald_ore', 'lapis_ore',
  'redstone_ore', 'copper_ore', 'deepslate_coal_ore', 'deepslate_iron_ore',
  'deepslate_gold_ore', 'deepslate_diamond_ore', 'deepslate_emerald_ore',
  'deepslate_lapis_ore', 'deepslate_redstone_ore', 'deepslate_copper_ore',
  'nether_gold_ore', 'quartz_ore', 'ancient_debris',
  'diamond', 'iron', 'gold', 'coal', 'emerald', 'lapis', 'redstone', 'copper', 'quartz', 'debris'
]

let _allBlockIds = null

function allBlockIds () {
  if (_allBlockIds) return _allBlockIds
  try {
    const data = JSON.parse(fs.readFileSync(
      path.join(__dirname, '..', 'dragonfly-block-states.json'), 'utf8'
    ))
    const names = Array.isArray(data.names) ? data.names : []
    _allBlockIds = [...new Set(names.filter(n => typeof n === 'string' && n.startsWith('minecraft:')))].sort()
  } catch (_) {
    _allBlockIds = [...ORE_BLOCK_IDS]
  }
  return _allBlockIds
}

function usageToggle (paramName = 'action', extra = []) {
  return {
    [paramName]: {
      type: 'enum',
      enumName: 'MeteorToggle',
      values: [...TOGGLE, ...extra],
      optional: true
    }
  }
}

function usageOreBlock (paramName = 'block') {
  return {
    [paramName]: {
      type: 'block',
      enumName: 'Block',
      values: ORE_BLOCK_IDS,
      optional: true
    }
  }
}

/** Full vanilla block picker with client icons (~1356 blocks from dragonfly-block-states.json). */
function usageAllBlocks (paramName = 'block') {
  return {
    [paramName]: {
      type: 'block',
      enumName: 'Block',
      values: allBlockIds(),
      optional: true
    }
  }
}

module.exports = {
  TOGGLE,
  ORE_BLOCK_IDS,
  ORE_SHORT_NAMES,
  allBlockIds,
  usageToggle,
  usageOreBlock,
  usageAllBlocks
}