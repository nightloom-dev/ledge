// A page for working on the machine alone: a table without a chain, wired the way main.tsx wires the real one.
// ?slow=4 stretches the push, ?zones shows the room the page panels take, ?owners gives some slots made-up owners.
// ?rest=30 plays 30 rounds out of sight and shows how the table lies then; `next()` in the console plays one more.

import '@fontsource-variable/gabarito/wght.css'
import { Engine, LocalFeed, type Table } from '../game/index.ts'
import { createStage } from './index.ts'

const query = new URLSearchParams(location.search)
const slow = Number(query.get('slow') ?? 1)
if (query.has('zones')) document.body.classList.add('zones')

const engine = await Engine.load(fetch('./game.wasm'))
const feed = new LocalFeed(engine)
const stage = createStage(document.getElementById('stage')!, {
  aim() {},
  drop: x => void feed.drop(x),
  slot: slot => {
    stage.choose(slot)
    void feed.buy(slot, 100_000, 300)
  },
})
const named = (table: Table) => {
  if (query.has('owners')) {
    for (const i of [1, 4]) if (!table.slots[i]!.owner) table.slots[i] = { ...table.slots[i]!, owner: `${i}${i + 3}a7c${i}e1b${i * 3}f2d90`.padEnd(64, '5'), price: 240 * i + 130 }
    if (!table.slots[2]!.owner) table.slots[2] = { ...table.slots[2]!, owner: feed.me, price: 450 }
  }
  return table
}

if (query.has('rest')) {
  // Its own engine: the feed goes on playing on the other one.
  const engine = await Engine.load(fetch('./game.wasm'))
  engine.bytes.set(feed.latest!.bytes)
  const player = new Uint8Array(32).fill(7)
  let now = 1e6
  const round = () => {
    for (let i = 0; i < 4; i++) {
      engine.give(player).wasm.join()
      engine.wasm.drop_coin(now, Math.round((0.6 + Math.random() * 8.8) * 1024))
    }
    now += 1e6
    engine.wasm.close(now)
    engine.give(crypto.getRandomValues(new Uint8Array(32))).wasm.land(now)
    return engine.bytes.slice()
  }
  for (let i = 0; i < Number(query.get('rest')); i++) engine.replay(round())
  stage.show(named(engine.read()), feed.me)
  const next = async () => {
    const start = round()
    stage.show(named(engine.read()), feed.me)
    await stage.play(engine.replay(start), feed.stepMs * slow)
    stage.show(named(engine.read()), feed.me)
  }
  Object.assign(window, { next })
} else {
  let played = -1
  feed.watch(() => {
    const { table, bytes } = feed.latest!
    if (table.phase === 'pushing' && played !== table.round) {
      played = table.round
      void stage.play(engine.replay(bytes), feed.stepMs * slow)
    }
    stage.show(named(table), feed.me)
  })
  stage.show(named(feed.latest!.table), feed.me)
  void feed.join()
}
Object.assign(window, { stage, feed })
