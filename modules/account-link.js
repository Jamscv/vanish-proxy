'use strict'

const { registerCommand, sendMessage } = require('./chat-commands')
const theme = require('../core/theme')
const {
  findAccountByMinecraft,
  isPlayerPlayAllowed
} = require('../core/account-store')
const CMD = 'link'

function playerProfile (player) {
  const p = player?.profile || {}
  return {
    uuid: p.uuid || p.xuid || player?.xuid || null,
    name: p.name || player?.username || null
  }
}

function cmdLabel (sub) {
  const p = theme.prefix || ''
  return `/${p}${CMD}${sub ? ' ' + sub : ''}`
}

module.exports = {
  name: 'AccountLink',
  description: 'Link website account to in-game profile',

  onPlayer (player) {
    const prof = playerProfile(player)
    const linked = findAccountByMinecraft(prof.uuid, prof.name)

    if (linked) {
      player._paradoxLinked = true
      player._paradoxAccount = linked
      player._paradoxAuthorized = isPlayerPlayAllowed(linked)
    }
  },

  onEnable () {
    registerCommand(CMD, 'Account link status', (player) => {
      const prof = playerProfile(player)
      const linked = findAccountByMinecraft(prof.uuid, prof.name)
      if (linked) {
        sendMessage(player, theme.line('Account',
          `§7linked to §f@${linked.username}` +
          (linked.minecraft?.name ? ` §8(§f${linked.minecraft.name}§8)` : '')))
      } else {
        sendMessage(player, theme.line('Account',
          '§7join to get a link code, then enter it at §fparadoxnetwork.online/dashboard'))
      }
    })
  }
}