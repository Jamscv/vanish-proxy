'use strict'

const { registerCommand, sendMessage } = require('./chat-commands')
const theme = require('../core/theme')
const {
  consumeLinkCode,
  findAccountByMinecraft,
  findArmedLinkForGamertag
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
      return
    }

    const armed = findArmedLinkForGamertag(prof.name)
    if (armed) {
      const code = armed.code
      setTimeout(() => {
        try {
          player.disconnect(
            '§1Paradox Network §8— §7Account Link\n\n' +
            `§7Gamertag: §f${prof.name}\n` +
            `§7Your code: §f${code}\n\n` +
            `§7Reconnect and run §f${cmdLabel(code)}\n` +
            '§8paradoxnetwork.online/dashboard'
          )
        } catch (e) {}
      }, 350)
    }
  },

  onEnable () {
    registerCommand(CMD, 'Link website account (/?link <code>)', (player, args) => {
      const code = (args[0] || '').trim()
      if (!code) {
        const prof = playerProfile(player)
        const linked = findAccountByMinecraft(prof.uuid, prof.name)
        if (linked) {
          sendMessage(player, theme.line('Account',
            `§7linked to §f@${linked.username}` +
            (linked.minecraft?.name ? ` §8(§f${linked.minecraft.name}§8)` : '')))
        } else {
          sendMessage(player, theme.line('Account',
            `§7create an account at §fparadoxnetwork.online\n` +
            `§7then run §f${cmdLabel('<code>')}`))
        }
        return
      }

      const result = consumeLinkCode(code, playerProfile(player))
      if (!result.ok) {
        const msgs = {
          missing_code: `§7usage: §f${cmdLabel('<code>')}`,
          invalid_code: '§7invalid or expired code',
          expired_code: '§7code expired — arm a new link on the dashboard',
          gamertag_mismatch: '§7gamertag does not match — use the name on your dashboard',
          already_linked_other: '§7this Minecraft account is linked to another user',
          no_profile: '§7could not read profile — reconnect and try again'
        }
        sendMessage(player, theme.error(msgs[result.error] || '§7link failed'))
        return
      }

      player._paradoxLinked = true
      player._paradoxAccount = result.account
      sendMessage(player, theme.line('Account',
        `§alinked to §f@${result.account.username}`))
    }, {
      code: { type: 'string', optional: true }
    })
  }
}