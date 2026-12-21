// Plays rounds on the live rollup and checks every push against the same rules in WebAssembly.
// node scripts/play.ts [--rounds 5] [--id 1] [--rpc url]

import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { ChainFeed, endpointFrom, tableFrom } from '../web/src/chain/index.ts'
import { Connection, Keypair } from '../web/src/chain/moves.ts'
import { Engine, type Push } from '../web/src/game/engine.ts'
import type { Receipt } from '../web/src/game/feed.ts'
import { readTable, seatOf, SLOTS, WIDTH } from '../web/src/game/table.ts'

const { values: flag } = parseArgs({ options: { rounds: { type: 'string', default: '5' }, id: { type: 'string', default: '1' }, rpc: { type: 'string' } } })
const rounds = Number(flag.rounds)
const engine = await Engine.load(readFileSync(new URL('../web/public/game.wasm', import.meta.url)))
const endpoint = endpointFrom(flag.rpc ?? null)
const feed = await ChainFeed.open({ endpoint, table: tableFrom(flag.id), key: await Keypair.generate() })
const rollup = new Connection(endpoint, 'confirmed')
const kept = { close: [] as string[], tick: [] as string[] }

const times: Record<string, number[]> = { 'move confirmation': [], 'close to land': [], 'whole push': [] }
/** The slot in which the rollup took the last `close`: the table then waits 400 slots for the draw. */
let closeSlot: number | null = null
const refused: string[] = []
let played = 0
let matched = 0
let bought = false
let dropped = 0

/** The dearest of these transactions, in compute units. A step that came too early costs next to nothing. */
async function units(signatures: string[]) {
  const all = await Promise.all(signatures.slice(-40).map(async signature => {
    const found = await rollup.getTransaction(signature as never, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 }).catch(() => null)
    return Number(found?.meta?.computeUnitsConsumed ?? 0)
  }))
  return Math.max(0, ...all)
}

async function slotsPerSecond() {
  const [a, from] = [Number(await rollup.getSlot()), performance.now()]
  await new Promise(done => setTimeout(done, 2000))
  return Math.round((Number(await rollup.getSlot()) - a) / (performance.now() - from) * 1000)
}

let finishing = false
async function finish(why?: string) {
  if (finishing) return
  finishing = true
  feed.onKept = null
  console.log()
  console.log(`${await slotsPerSecond().catch(() => '?')} slots per second; compute units: close ${await units(kept.close)}, tick up to ${await units(kept.tick)} `
    + `(${kept.close.length} close and ${kept.tick.length} tick sent from a key without SOL)`)
  console.table(Object.fromEntries(Object.entries(times).map(([name, all]) => {
    const sorted = [...all].sort((a, b) => a - b)
    return [name, { n: all.length, 'min ms': sorted[0], 'median ms': sorted[sorted.length >> 1], 'max ms': sorted.at(-1) }]
  })))
  const pass = !why && played >= rounds && matched === played && dropped > 0 && bought
  console.log(`${pass ? 'PASS' : 'FAIL'}: ${matched}/${played} pushes match the replay, ${dropped} coins dropped, slot ${bought ? '' : 'not '}bought`
    + `${refused.length ? `, refused: ${refused.join(', ')}` : ''}${why ? `, ${why}` : ''}`)
  feed.stop()
  process.exit(pass ? 0 : 1)
}

async function move(name: string, receipt: Promise<Receipt>) {
  const r = await receipt
  if (r.ok) times['move confirmation']!.push(r.ms)
  else refused.push(`${name} ${r.reason}`)
  return r.ok
}

/** One player's turn: a few coins, and in the first turn the cheapest slot. */
async function act() {
  for (let i = 0; i < 3; i++) if (await move('drop', feed.drop(0.5 + Math.random() * (WIDTH - 1)))) dropped++
  if (bought) return
  const { table } = feed.latest!
  const cheapest = [...table.slots.keys()].slice(0, SLOTS).sort((a, b) => table.slots[a]!.price - table.slots[b]!.price)[0]!
  const price = table.slots[cheapest]!.price
  if (price <= (seatOf(table, feed.me)?.cents ?? 0)) bought = await move('buy', feed.buy(cheapest, price, price + 100))
}

let drawingAt: number | null = null
let pushing: { push: Push; at: number } | null = null
let turn = -1

feed.onKept = (kind, receipt) => {
  if (receipt.ok) kept[kind].push(receipt.signature)
  else if (!refused.includes(`${kind} ${receipt.reason}`)) refused.push(`${kind} ${receipt.reason}`)
}

feed.watch(() => {
  const { table, bytes } = feed.latest!
  const now = performance.now()
  if (table.phase === 'drawing') [drawingAt, closeSlot] = [drawingAt ?? now, table.deadline - 400]
  if (table.phase === 'pushing' && !pushing) {
    if (drawingAt !== null) times['close to land']!.push(Math.round(now - drawingAt))
    if (closeSlot !== null && table.step === 0) console.log(`round ${table.round}: the draw landed ${table.deadline - table.stepSlots - closeSlot} slots after close`)
    pushing = { push: engine.replay(bytes.slice()), at: now }
    drawingAt = closeSlot = null
  }
  if (table.phase !== 'open') return
  if (pushing && table.round > pushing.push.round) {
    const { push, at } = pushing
    pushing = null
    const end = readTable(push.end)
    // What the push decides: the draw's winnings, the slots and every coin. Seats may change while it runs.
    const same = (from: number, to?: number) => Buffer.from(bytes.subarray(from, to)).equals(Buffer.from(push.end.subarray(from, to)))
    const ok = table.round === end.round && same(72, 232) && same(2792)
    played++
    if (ok) matched++
    times['whole push']!.push(Math.round(now - at))
    console.log(`round ${push.round}: ${push.falls.length} coins fell, chain ${ok ? 'matches' : 'DIFFERS FROM'} the replay`)
    if (played >= rounds) void finish()
  }
  if (turn !== table.round && feed.left() > 500) {
    turn = table.round
    void act()
  }
})

setTimeout(() => { if (!feed.latest) void finish('no table: is it open and delegated?') }, 10_000)
setTimeout(() => void finish('out of time'), 30_000 + rounds * 12_000)
