import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Engine, hex, nameOf, type Table } from '../src/game/index.ts'
import { compare, dropped, holders, isLate, loweringCosts } from '../src/hud/compare.ts'
import { offer, purseOf } from '../src/hud/hint.ts'
import { Log } from '../src/hud/log.ts'

const engine = await Engine.load(readFileSync(new URL('../public/game.wasm', import.meta.url)))
const [ann, bob] = [new Uint8Array(32).fill(9), new Uint8Array(32).fill(40)]
const me = hex(ann)

const plain = (text: string) => text.replaceAll('\u00a0', ' ')

/** Runs one or more moves and tells what changed on the table. */
function after(moves: () => void) {
  const before = engine.read()
  moves()
  return compare(before, engine.read(), me).map(n => [n.who && nameOf(n.who), plain(n.text)])
}
const push = (draw: number) => {
  engine.wasm.close(engine.read().deadline)
  engine.give(new Uint8Array(32).fill(draw)).wasm.land(0)
  while (engine.read().phase === 'pushing') engine.wasm.tick()
}

test('moves of one round are told apart', () => {
  engine.give(new Uint8Array(32).fill(3)).wasm.set(500, 10, 200)
  push(77)
  const [a, b] = [nameOf(me), nameOf(hex(bob))]
  assert.deepEqual(after(() => { engine.give(ann).wasm.join() }), [[a, 'sat down with 20 free coins']])
  assert.deepEqual(after(() => { engine.give(ann).wasm.buy(0, 4, 100, 640) }), [[a, 'bought slot 5 for 1']])
  assert.deepEqual(after(() => { engine.give(ann).wasm.reprice(0, 4, 700) }), [[a, 'set slot 5 to 7']])
  const cy = new Uint8Array(32).fill(70)
  assert.deepEqual(after(() => { engine.give(cy).wasm.join(); engine.wasm.drop_coin(0, 1024) }).map(n => n[1]), ['sat down with 20 free coins', 'dropped a coin'])
  engine.give(bob).wasm.join()
  assert.deepEqual(after(() => {
    engine.give(bob).wasm.buy(0, 4, 700, 1400)
    engine.wasm.drop_coin(0, 2048)
    engine.wasm.drop_coin(0, 4096)
  }), [[b, 'dropped 2 coins'], [b, 'bought slot 5 from you for 7']])
  assert.deepEqual(after(() => {}), [])
})

test('a push names everyone it paid', () => {
  const before = engine.read()
  const won = [0, 4, 0, 2, 3, 0, 0, 1]
  const slots = before.slots.map((s, i) => (i === 1 || i === 7 ? { ...s, owner: me } : s))
  before.slots = slots
  const next: Table = { ...before, round: before.round + 1, won }
  assert.deepEqual(compare(before, next, me).map(n => plain(n.text)), [
    `Push ${next.round}: ${nameOf(hex(bob))} +3, free slots +2`, 'won 5 past slots 2 and 8'])
  const sold = { ...next, slots: slots.map((s, i) => (i === 1 ? { ...s, owner: hex(bob), paid: 450 } : s)) }
  assert.equal(compare(before, sold, me).map(n => plain(n.text)).at(-1), 'bought slot 2 from you for 4.5')
  const free = { ...next, slots: next.slots.map(s => ({ ...s, owner: null })) }
  assert.ok(compare(before, free, me).some(n => n.text === 'could not pay the rent and lost slot 5'))
})

test('drops in a row share a line and keep the latest transaction', () => {
  const log = new Log(me)
  log.add([dropped(me, 1)])
  log.sign({ kind: 'drop', signature: 'one', ms: 0 })
  log.add([dropped(me, 2)])
  log.sign({ kind: 'drop', signature: 'two', ms: 0 })
  log.sign({ kind: 'buy', signature: 'three', ms: 0 })
  log.add([{ kind: 'buy', who: me, text: 'bought slot 1 for 1' }])
  assert.deepEqual(log.entries.map(e => [e.text, e.signature]), [['bought slot 1 for 1', 'three'], ['dropped 3 coins', 'two']])
})

test('an answer that comes late does not turn the table back', () => {
  const at = (round: number, phase: Table['phase'], step = 0): Table => ({ ...engine.read(), round, phase, step })
  assert.ok(isLate(at(7, 'open'), at(7, 'drawing')))
  assert.ok(isLate(at(7, 'pushing', 3), at(7, 'pushing', 4)))
  assert.ok(isLate(at(6, 'pushing', 17), at(7, 'open')))
  assert.ok(!isLate(at(7, 'open'), at(6, 'pushing', 17)))
  assert.ok(!isLate(at(0, 'open'), at(7, 'open')), 'a table that was set up anew')
})

test('a page that has just opened tells who owns the edge', () => {
  const table = engine.read()
  table.slots = table.slots.map((s, i) => ({ ...s, owner: i < 2 ? me : i === 4 ? hex(bob) : null, price: i === 4 ? 1400 : 100 }))
  assert.deepEqual(holders(table, me).map(n => plain(n.text)), [
    'hold slots 1 and 2', 'holds slot 5, yours for 14', 'Slots 3, 4, 6, 7 and 8 are free, 1 coin each'])
  table.slots = table.slots.map(s => ({ ...s, owner: null }))
  assert.deepEqual(holders(table, me).map(n => plain(n.text)), ['Every slot is free, 1 coin each'])
})

test('a slot is only offered to a purse that can pay it', () => {
  const table = engine.read()
  const poor = 'aa'.repeat(32)
  table.seats = [{ key: poor, cents: 500, active: 0 }]
  const priced = (prices: number[]) => ({ ...table, slots: table.slots.map((s, i) => ({ ...s, owner: hex(bob), price: prices[i]! })) })
  assert.equal(purseOf(table, poor), 500)
  assert.equal(offer(priced([900, 900, 900, 900, 900, 900, 900, 400]), poor), 7)
  assert.equal(offer(priced(Array(8).fill(501)), poor), undefined)
})

test('asking less costs 4% of the difference, asking more nothing', () => {
  assert.equal(loweringCosts(2000, 1000), 40)
  assert.equal(loweringCosts(1000, 2000), 0)
})
