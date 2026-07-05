'use strict'

const { registerCommand, sendMessage } = require('./chat-commands')
const theme = require('../core/theme')
const { consumeLinkCode, findAccountByMinecraft } = require('../core/account-store')

function playerProfile (player) {
  const p = player?.profile || {}
  return {
    uuid: p.uuid || p.xuid || player?.xuid || null,
    name: p.name || player?.username || null
  }
}

module.exports = {
  name: 'AccountLink',
  description: 'Link Microsoft web account to in-game profile',

  onPlayer (player) {
    const prof = playerProfile(player)
    const linked = findAccountByMinecraft(prof.uuid, prof.name)
    player._paradoxLinked = !!linked
    player._paradoxAccount = linked
  },

  onEnable () {
    registerCommand('link', 'Link Paradox web account (.link <code>)', (player, args) => {
      const code = (args[0] || '').trim()
      if (!code) {
        const prof = playerProfile(player)
        const linked = findAccountByMinecraft(prof.uuid, prof.name)
        if (linked) {
          sendMessage(player, theme.line('Account',
            `§7linked as §f${linked.displayName}` +
            (linked.minecraft?.name ? ` §8(§f${linked.minecraft.name}§8)` : '')))
        } else {
          sendMessage(player, theme.line('Account',
            '§7sign in at §fparadoxnetwork.online §7and run §f.link <code>'))
        }
        return
      }

      const result = consumeLinkCode(code, playerProfile(player))
      if (!result.ok) {
        const msgs = {
          missing_code: '§7usage: §f.link <code>',
          invalid_code: '§7invalid or used code',
          expired_code: '§7code expired — generate a new one on the website',
          account_missing: '§7web account not found',
          already_linked_other: '§7this Minecraft account is already linked elsewhere',
          no_profile: '§7could not read your profile — reconnect and try again'
        }
        sendMessage(player, theme.error(msgs[result.error] || '§7link failed'))
        return
      }

      player._paradoxLinked = true
      player._paradoxAccount = result.account
      sendMessage(player, theme.line('Account',
        `§alinked to §f${result.account.displayName}`))
    }, {
      code: { type: 'string', optional: true }
    })
  }
}