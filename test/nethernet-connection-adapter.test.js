'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { NetherNetConnectionAdapter } = require('../core/nethernet-connection-adapter')

class FakeConnection extends EventEmitter {
  sent = []
  send (data) { this.sent.push(Buffer.from(data)) }
  async provesKey (key) { return key === 'verified-key' }
  close () { this.emit('close') }
}

test('routes login packets separately until DTLS identity matches the verified login key', async () => {
  const peer = new FakeConnection()
  const adapter = new NetherNetConnectionAdapter(peer, '127.0.0.1:1234')
  const received = []
  const login = []
  adapter.onLoginPacket = data => login.push(data.toString())
  adapter.onEncapsulated = data => received.push(data.toString())
  peer.emit('message', Buffer.from('login'))
  assert.deepEqual(login, ['login'])
  assert.deepEqual(received, [])
  await assert.rejects(adapter.authorize('wrong-key'), /identity/)
  assert.deepEqual(received, [])
  await adapter.authorize('verified-key')
  peer.emit('message', Buffer.from('game'))
  assert.deepEqual(received, ['game'])
  adapter.sendReliable(Buffer.from('reply'))
  assert.equal(peer.sent[0].toString(), 'reply')
  adapter.close()
  assert.equal(adapter.connected, false)
})
