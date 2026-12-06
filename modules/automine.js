'use strict'

const { registerCommand, sendMessage } = require('./chat-commands')
const theme = require('../core/theme')

const typeOptions = [
  { id: 'iron', label: 'Iron' },
  { id: 'gold', label: 'Gold' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'coal', label: 'Coal' },
  { id: 'emerald', label: 'Emerald' },
  { id: 'lapis', label: 'Lapis' },
  { id: 'redstone', label: 'Redstone' },
  { id: 'copper', label: 'Copper' },
  { id: 'debris', label: 'Ancient Debris' },
  { id: 'quartz', label: 'Quartz' }
]
const ORE_FILTERS = Object.fromEntries(typeOptions.map(({ id }) => [id, id === 'iron']))

function veinSize (tracker, target, oreName) {
  const blocks = tracker?._oreTracker?.map
  if (!blocks) return 1
  const pending = [target]
  const visited = new Set()
  while (pending.length && visited.size < 256) {
    const pos = pending.pop()
    const key = `${pos.x},${pos.y},${pos.z}`
    if (visited.has(key)) continue
    visited.add(key)
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const neighbor = { x: pos.x + dx, y: pos.y + dy, z: pos.z + dz }
      const found = blocks.get(`${neighbor.x},${neighbor.y},${neighbor.z}`)
      if (found?.name?.includes(oreName)) pending.push(neighbor)
    }
  }
  return visited.size
}

function scheduleContinue (player, packet, action) {
  clearTimeout(player._amRepeat)
  const upstream = player.upstream
  if (!upstream?.write || !player._amEnabled) return
  player._amRepeat = setTimeout(() => {
    if (!player._amEnabled || player.upstream !== upstream) return
    const params = {
      ...packet,
      tick: Number(packet.tick || 0) + 1,
      input_data: { ...packet.input_data, block_action: true },
      block_action: [{ action: 'continue_break', position: action.position, face: action.face }]
    }
    upstream.write('player_auth_input', params)
  }, 250)
}

function bind (player) {
  if (player._automineBound) return
  player._automineBound = true
  player._amEnabled = player._amEnabled === true
  if (!player._amTypes) player._amTypes = { ...ORE_FILTERS }
  if (!Number.isInteger(player._amMinVein)) player._amMinVein = 1
  player.on('serverbound', data => {
    if (data.name !== 'player_auth_input' || !player._amEnabled) return
    const packet = data.params
    const actions = packet?.block_action
    if (!Array.isArray(actions) || !actions.length) return
    const stop = actions.some(action => ['stop_break', 'abort_break'].includes(action.action))
    if (stop) { clearTimeout(player._amRepeat); return }
    const action = actions.find(item => ['start_break', 'continue_break', 'crack_break'].includes(item.action) && item.position)
    if (!action) return
    const block = player._oreTracker?.map?.get(`${action.position.x},${action.position.y},${action.position.z}`)
    const match = typeOptions.find(({ id }) => player._amTypes[id] && block?.name?.includes(id === 'debris' ? 'ancient_debris' : `${id}_ore`))
    if (!match || veinSize(player, action.position, match.id === 'debris' ? 'ancient_debris' : `${match.id}_ore`) < player._amMinVein) return
    scheduleContinue(player, packet, action)
  })
  player.once('close', () => clearTimeout(player._amRepeat))
}

function setEnabled (player, enabled) {
  player._amEnabled = enabled
  if (!enabled) clearTimeout(player._amRepeat)
}

module.exports = {
  name: 'AutoMine',
  description: 'Continues a manually initiated ore break with standard server-validated mining actions.',
  category: 'World',
  typeOptions,
  onPlayer (player) { bind(player) },
  onEnable () {
    registerCommand('automine', 'Toggle standard mining action repetition', (player, args) => {
      const value = (args[0] || '').toLowerCase()
      if (value === 'on' || value === 'off') {
        setEnabled(player, value === 'on')
        return sendMessage(player, theme.toggle('AutoMine', player._amEnabled))
      }
      const type = typeOptions.find(option => option.id === value)
      const state = (args[1] || '').toLowerCase()
      if (type && (state === 'on' || state === 'off')) {
        player._amTypes ||= { ...ORE_FILTERS }
        player._amTypes[type.id] = state === 'on'
        return sendMessage(player, theme.line('AutoMine', `${type.label} ${state.toUpperCase()}`))
      }
      if (value === 'minvein' && Number.isInteger(Number(args[1])) && Number(args[1]) >= 1 && Number(args[1]) <= 64) {
        player._amMinVein = Number(args[1])
        return sendMessage(player, theme.line('AutoMine', `Minimum vein ${player._amMinVein}`))
      }
      sendMessage(player, theme.line('AutoMine', 'use .automine on/off or .automine <ore> on/off'))
    })
  },
  setEnabled,
  bind
}
