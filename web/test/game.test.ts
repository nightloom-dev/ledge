import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Engine, readTable, seatOf, hex, slotAt } from '../src/game/index.ts'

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
  const { deadline } = engine.read()
  assert.equal(engine.give(key).wasm.buy(deadline - 1, 5, 100, 730), 0)
  assert.equal(engine.wasm.drop_coin(deadline - 1, 3 * 1024), 0)
  const table = readTable(engine.bytes)
  assert.deepEqual(table.slots[5], { price: 730, paid: 100, earned: 0, owner: hex(key) })
  assert.equal(seatOf(table, hex(key))?.cents, 1800)
  assert.equal(table.round, 1)
  assert.equal(table.drops, 1)
  assert.equal(table.phase, 'open')
  assert.equal(table.openSlots, 500)
  assert.ok(table.coins.some(c => c.x === 3 && c.y === 0.5))
  assert.equal(table.coins.reduce((sum, c) => sum + c.value * 100, 0) + table.hopper + 1800, table.issued)
})

test('a replayed push ends where the rules end', () => {
  open()
  engine.wasm.close(0)
  engine.give(new Uint8Array(32).fill(200)).wasm.land(0)
  const start = engine.bytes.slice()
  const push = engine.replay(start)
  assert.equal(push.frames.length, 18)
  const won = readTable(push.end).won
  const seen = [0, 0, 0, 0, 0, 0, 0, 0]
  for (const fall of push.falls) seen[slotAt(fall.coin.x)]! += fall.coin.value
  assert.equal(seen.reduce((a, b) => a + b), won.reduce((a, b) => a + b))
})
