'use strict'

const theme = require('./theme')
const { sendSystemChat } = require('./chat')
const { getArmedLinkReminder } = require('./player-access')

function sendLobbyTitle (player, hint) {
  const prefix = theme.prefix || '?'
  try {
    if (hint) {
      player.queue('set_title', {
        type: 'title',
        text: '§1Vanish Proxy',
        fade_in_time: 5,
        stay_time: 160,
        fade_out_time: 10,
        xuid: '',
        platform_online_id: '',
        filtered_message: ''
      })
      player.queue('set_title', {
        type: 'subtitle',
        text: `§7Run §f${hint.command}§7 in chat`,
        fade_in_time: 5,
        stay_time: 160,
        fade_out_time: 10,
        xuid: '',
        platform_online_id: '',
        filtered_message: ''
      })
    } else {
      player.queue('set_title', {
        type: 'title',
        text: '§1Vanish Proxy',
        fade_in_time: 5,
        stay_time: 120,
        fade_out_time: 10,
        xuid: '',
        platform_online_id: '',
        filtered_message: ''
      })
      player.queue('set_title', {
        type: 'subtitle',
        text: `§7Open the local Vanish Proxy dashboard, then §f/?${prefix}link <code>`,
        fade_in_time: 5,
        stay_time: 120,
        fade_out_time: 10,
        xuid: '',
        platform_online_id: '',
        filtered_message: ''
      })
    }
  } catch (e) {}
}

function sendLobbySpawn (player, config) {
  const runtimeId = BigInt(Math.floor(Math.random() * 0x7ffffff) + 1)
  const entityId = runtimeId
  const version = config.get('proxy.version', '1.26.30')
  const levelName = config.get('proxy.levelName', '§1§lVanish Proxy §8| §7Link Account')
  const prefix = theme.prefix || '?'
  const hint = getArmedLinkReminder(player)

  try {
    player.queue('start_game', {
      entity_id: entityId,
      runtime_entity_id: runtimeId,
      player_gamemode: 'adventure',
      player_position: { x: 0.5, y: 64, z: 0.5 },
      rotation: { x: 0, z: 0 },
      seed: BigInt(1),
      biome_type: 1,
      biome_name: 'plains',
      dimension: 'overworld',
      generator: 1,
      world_gamemode: 'adventure',
      hardcore: false,
      difficulty: 0,
      spawn_position: { x: 0, y: 64, z: 0 },
      achievements_disabled: true,
      editor_world_type: 'not_editor',
      created_in_editor: false,
      exported_from_editor: false,
      day_cycle_stop_time: -1,
      edu_offer: 0,
      edu_features_enabled: false,
      edu_product_uuid: '',
      rain_level: 0,
      lightning_level: 0,
      has_confirmed_platform_locked_content: true,
      is_multiplayer: true,
      broadcast_to_lan: true,
      xbl_broadcast_mode: 0,
      platform_broadcast_mode: 0,
      enable_commands: true,
      is_texturepacks_required: false,
      gamerules: [
        { name: 'naturalregeneration', editable: false, type: 'bool', value: false },
        { name: 'doDaylightCycle', editable: false, type: 'bool', value: false }
      ],
      experiments: [],
      experiments_previously_used: false,
      bonus_chest: false,
      map_enabled: false,
      permission_level: 'member',
      server_chunk_tick_range: 4,
      has_locked_behavior_pack: false,
      has_locked_resource_pack: false,
      is_from_locked_world_template: false,
      msa_gamertags_only: true,
      is_from_world_template: false,
      is_world_template_option_locked: false,
      only_spawn_v1_villagers: false,
      persona_disabled: false,
      custom_skins_disabled: false,
      emote_chat_muted: false,
      game_version: version,
      limited_world_width: 16,
      limited_world_height: 16,
      is_new_nether: true,
      edu_resource_uri: { button_name: '', link_uri: '', button_visible: false },
      experimental_gameplay_override: false,
      chat_restriction_level: 0,
      disable_player_interactions: false,
      server_identifier: 'paradox-link-lobby',
      world_identifier: 'paradox-link-lobby',
      scenario_id: '',
      owner_identifier: '',
      level_id: levelName,
      world_name: 'Vanish Proxy Link Lobby',
      premium_world_template_id: '00000000-0000-0000-0000-000000000000',
      is_trial: false,
      rewind_history_size: 0,
      server_authoritative_block_breaking: false,
      current_tick: BigInt(0),
      enchantment_seed: 0,
      block_properties: [],
      itemstates: [],
      player_property_data: { int_properties: [], float_properties: [] },
      chronicle_on: false,
      server_engine: '',
      property_data: { int_properties: [], float_properties: [] },
      block_pallette_checksum: [],
      world_template_id: '00000000-0000-0000-0000-000000000000',
      client_side_generation: false,
      block_network_ids_are_hashes: false,
      server_authoritative_inventory: true,
      tick_death_system_enabled: false,
      server_authoritative_sound_system: true,
      tick_current: 0,
      engine: '',
      spawn_biome_type: 'default',
      custom_biome_name: '',
      player_permission_level: 'member',
      server_id: '',
      world_id: '',
      scenario_name: '',
      owner_id: '',
      trust_level: 'visitor'
    })

    player._runtimeId = runtimeId
    player.queue('play_status', { status: 'player_spawn' })
    player.queue('set_spawn_position', {
      spawn_type: 'player_spawn',
      player_position: { x: 0, y: 64, z: 0 },
      dimension: 0
    })
    player.queue('chunk_radius_update', { chunk_radius: 2 })
    player.queue('game_rules_changed', {
      rules: [
        { name: 'naturalregeneration', editable: false, type: 1, value: false },
        { name: 'doDaylightCycle', editable: false, type: 1, value: false }
      ]
    })
    player.queue('set_commands_enabled', { enabled: true })
    player.queue('available_commands', {
      command_data: [{
        name: `${prefix}link`,
        description: `${theme.primary}Link your Vanish Proxy account`,
        flags: 0,
        permission_level: 'any',
        alias: -1,
        chained_subcommand_offsets: [],
        overloads: [{ chaining: false, parameters: [] }]
      }, {
        name: `${prefix}help`,
        description: `${theme.primary}Show link help`,
        flags: 0,
        permission_level: 'any',
        alias: -1,
        chained_subcommand_offsets: [],
        overloads: [{ chaining: false, parameters: [] }]
      }],
      enum_values: [],
      enums: [],
      dynamic_enums: [],
      enum_values_post_size: 0
    })

    sendLobbyTitle(player, hint)

    setTimeout(() => {
      try {
        if (hint) {
          sendSystemChat(player,
            `${theme.line('Link', `§7type §f${hint.command}§7 in chat to link your account`)}\n` +
            `§8Modules unlock after you reconnect`)
        } else {
          sendSystemChat(player,
            `${theme.line('Link', '§7arm your gamertag in the local Vanish Proxy dashboard')}\n` +
            `§7then run §f/?${prefix}link <code>`)
        }
      } catch (e) {}
    }, 600)

    return true
  } catch (e) {
    return false
  }
}

function startLinkLobby (player, config) {
  player._paradoxLinkLobby = true
  player._paradoxAuthorized = false

  const begin = () => {
    const ok = sendLobbySpawn(player, config)
    if (!ok) {
      const name = player.profile?.name || 'Player'
      player.disconnect(
        '§1Vanish Proxy §8— §7Account Required\n\n' +
        `§7Hi §f${name}§7 — link your account first.\n\n` +
        '§7Open the local Vanish Proxy dashboard.'
      )
    }
  }

  if (player.status >= 3) begin()
  else player.once('join', begin)

  player.on('clientbound', (data, des) => {
    if (!player._paradoxLinkLobby) return
    if (data.name === 'set_local_player_as_initialized') return
  })

  player.on('serverbound', (data, des) => {
    if (!player._paradoxLinkLobby) return
    if (data.name === 'request_chunk_radius') {
      des.canceled = true
      player.queue('chunk_radius_update', { chunk_radius: data.params.chunk_radius || 2 })
    }
  })
}

module.exports = { startLinkLobby, sendLobbyTitle }
