'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { measureRelayConnection } = require('../modules/lifeboatmode')

test('diagnostics measures the connected upstream ping without changing gameplay state', async () => {
  let clock = 100
  let pings = 0
  const player = {
    profile: { xuid: '2535459876543210' },
    upstream: {
      options: { transport: 'nethernet' },
      async ping () { pings++; clock += 37 }
    }
  }
  const result = await measureRelayConnection(player, () => clock)
  assert.deepEqual(result, { roundTripMs: 37, authenticated: true, transport: 'NetherNet' })
  assert.equal(pings, 1)
  assert.deepEqual(Object.keys(player), ['profile', 'upstream'])
})

test('diagnostics rejects absent destinations and reports unverified player identity honestly', async () => {
  await assert.rejects(measureRelayConnection({}), /not ready/)
  const result = await measureRelayConnection({
    profile: { xuid: '' },
    upstream: { options: { transport: 'raknet' }, async ping () {} }
  })
  assert.equal(result.authenticated, false)
  assert.equal(result.transport, 'RakNet')
})
