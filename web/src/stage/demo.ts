// A page for working on the machine alone: a table without a chain, wired the way main.tsx wires the real one.
// ?slow=4 stretches the push, ?zones shows the room the page panels take, ?owners gives some slots made-up owners.

import '@fontsource-variable/hanken-grotesk/wght.css'
import '@fontsource/alfa-slab-one/latin.css'
import { Engine, LocalFeed } from '../game/index.ts'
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

let played = -1
feed.watch(() => {
  const { table, bytes } = feed.latest!
  if (table.phase === 'pushing' && played !== table.round) {
    played = table.round
    void stage.play(engine.replay(bytes), feed.stepMs * slow)
  }
  if (query.has('owners')) {
    for (const i of [1, 4, 6]) if (!table.slots[i]!.owner) table.slots[i] = { ...table.slots[i]!, owner: `${i}${i + 3}a7c${i}e1b${i * 3}f2d90`.padEnd(64, '5'), price: 240 * i + 130 }
  }
  stage.show(table, feed.me)
})
stage.show(feed.latest!.table, feed.me)
void feed.join()
Object.assign(window, { stage, feed })
