'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { LoginState, LoginPhase } = require('bedrock-protocol/src/auth/loginState')
const { netherNetRelayPlayer } = require('../core/nethernet-relay-player')

const packet = { data: { params: { protocol_version: 2225, tokens: {
  identity: JSON.stringify({ Token: 'token' }), client: 'skin'
} } } }
class Base extends EventEmitter {
  constructor (server, connection) {
    super()
    this.connection = connection
    this.loginState = new LoginState()
    this.writes = []
    this.status = 2
  }
  handleClientProtocolVersion () { return true }
  write (name, params) { this.writes.push([name, params]) }
  rejectLogin (error) { this.error = error; this.loginState.reject() }
}
const Player = netherNetRelayPlayer(Base)
const verified = {
  authentication: { authenticated: true, method: 'oidc' },
  identity: { displayName: 'Player', identity: 'uuid', XUID: '12345' },
  clientPublicKeyBase64: 'verified-key', clientData: {}
}

test('accepts verified Xbox login only after channel key proof', async () => {
  const player = new Player({}, { authorize: async key => assert.equal(key, 'verified-key') })
  player.verifyLogin = async () => verified
  await player.onLogin(packet)
  assert.equal(player.loginState.phase, LoginPhase.Complete)
  assert.equal(player.profile.xuid, '12345')
  assert.equal(player.writes[0][0], 'play_status')
  assert.equal(player.writes.some(([name]) => name === 'server_to_client_handshake'), false)
})

test('rejects channel identity mismatch', async () => {
  const player = new Player({}, { authorize: async () => { throw new Error('identity mismatch') } })
  player.verifyLogin = async () => verified
  await player.onLogin(packet)
  assert.equal(player.loginState.phase, LoginPhase.Rejected)
  assert.equal(player.writes.length, 0)
})

test('rejects unauthenticated Xbox login before channel authorization', async () => {
  let authorized = false
  const player = new Player({}, { authorize: async () => { authorized = true } })
  player.verifyLogin = async () => ({ ...verified, authentication: { authenticated: false } })
  await player.onLogin(packet)
  assert.equal(player.loginState.phase, LoginPhase.Rejected)
  assert.equal(authorized, false)
})
