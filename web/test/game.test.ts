import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Engine, readTable, seatOf, hex } from '../src/game/index.ts'

const engine = await Engine.load(readFileSync(new URL('../public/game.wasm', import.meta.url)))
const key = new Uint8Array(32).fill(9)

function open() {
  engine.give(new Uint8Array(32).fill(3)).wasm.set(500, 10, 200)
}

test('a table reads back what was written', () => {
  open()
  assert.equal(engine.give(key).wasm.join(), 0)
  // The table starts with its deadline at 0, so trading opens after the first push.
  engine.wasm.close(0)
  engine.give(new Uint8Array(32).fill(77)).wasm.land(0)
  while (engine.read().phase === 'pushing') engine.wasm.tick()
  const { deadline, slots } = engine.read()
  // One of the regulars may have been faster: any slot the player can pay for will do.
  const slot = slots.findIndex(s => s.price <= 1000)
  const { price } = slots[slot]!
  assert.equal(engine.give(key).wasm.buy(deadline - 1, slot, price, 730), 0)
  assert.equal(engine.wasm.drop_coin(deadline - 1, 3 * 1024), 0)
  const table = readTable(engine.bytes)
  assert.deepEqual(table.slots[slot], { price: 730, paid: price, earned: 0, owner: hex(key) })
  assert.equal(seatOf(table, hex(key))?.cents, 1900 - price)
  assert.equal(table.round, 1)
  assert.equal(table.drops, 4, 'the player and the three regulars')
  assert.equal(table.phase, 'open')
  assert.equal(table.openSlots, 500)
  assert.ok(table.coins.some(c => c.x === 3 && c.y === 0.5))
  assert.equal(table.coins.reduce((sum, c) => sum + c.value * 100, 0) + table.hopper + table.seats.reduce((sum, s) => sum + s.cents, 0), table.issued)
})

test('the coins seen falling are the coins paid out, slot by slot', () => {
  open()
  for (let n = 0; n < 200; n++) {
    engine.wasm.close(engine.read().deadline)
    engine.give(new Uint8Array(32).map((_, i) => (n * 73 + i * 41 + n * i * 7) % 256)).wasm.land(0)
    const push = engine.replay(engine.bytes.slice())
    assert.equal(push.frames.length, 18)
    const seen = [0, 0, 0, 0, 0, 0, 0, 0]
    for (const fall of push.falls) seen[fall.slot]! += fall.coin.value
    assert.deepEqual(seen, readTable(push.end).won, `push ${n}`)
  }
})
