// Wires the four parts together: the feed brings tables, the stage plays pushes, the hud shows the rest.

import { createRoot } from 'react-dom/client'
import { connect } from './chain/index.ts'
import { Engine, LocalFeed, readTable, type Feed, type Push, type Table } from './game/index.ts'
import { compare, opening, type News } from './hud/compare.ts'
import { dropSpot } from './hud/hint.ts'
import { Hud, type Checks } from './hud/index.tsx'
import { Log } from './hud/log.ts'
import { Moves } from './hud/moves.ts'
import { createStage } from './stage/index.ts'

const root = createRoot(document.getElementById('hud')!)

/** A move sent later than this before the deadline would arrive after it. */
const LATE_MS = 150

function start(engine: Engine, feed: Feed) {
  const log = new Log(feed.me)
  const checks: Checks = { done: 0, matched: 0, lastRound: null, moves: 0, lastMs: null, steps: 0, step: null }
  /** The table on show; a push holds it back until the last coin has landed. */
  let table: Table | null = null
  let previous: Table | null = null
  let chosen: number | null = null
  let notice: string | null = null
  /** A drop asked for while trading was closed. */
  let waiting: number | null = null
  let playing = false
  let muted = false
  /** News that would give away a push which is still playing. */
  let kept: News[] = []
  let expected: Push | null = null

  feed.onKept = (move, receipt) => {
    if (!receipt.ok) return
    checks.steps++
    if (move === 'tick') checks.step = receipt.signature
  }

  const moves = new Moves(
    feed,
    sent => { checks.moves++; checks.lastMs = sent.ms; notice = null; if (sent.signature !== 'local') log.sign(sent); draw() },
    why => { notice = why; draw() },
  )

  const stage = createStage(document.getElementById('machine')!, { aim() {}, drop, slot: choose })

  function draw() {
    if (!table) return
    root.render(
      <Hud
        feed={feed} table={table} chosen={chosen} notice={notice} waiting={waiting !== null}
        log={log.entries} checks={{ ...checks }} plate={slot => stage.plate(slot)}
        muted={muted} onMute={() => { muted = !muted; stage.mute(muted); draw() }}
        onChoose={choose} onDrop={drop} onRefill={() => void moves.join()}
        onBuy={(slot, max, ask) => moves.buy(slot, max, ask)}
        onReprice={(slot, ask) => moves.reprice(slot, ask)}
      />,
    )
  }

  function choose(slot: number | null) {
    chosen = slot
    notice = null
    stage.choose(slot)
    draw()
  }

  function drop(x = dropSpot(feed.latest!.table, feed.me)) {
    if (feed.latest!.table.phase === 'open' && feed.left() > LATE_MS) void send(x)
    else waiting = x
    draw()
  }

  async function send(x: number) {
    const receipt = await moves.drop(x)
    if (receipt.ok || receipt.reason !== 'closed') return
    // Too late for this round: the coin goes into the next one.
    waiting = x
    notice = null
    draw()
  }

  async function play(bytes: Uint8Array) {
    playing = true
    const push = engine.replay(bytes)
    expected = push
    await stage.play(push, feed.stepMs)
    playing = false
    notice = null
    // On a slow machine the next push may have begun already.
    const { table: now, bytes: latest } = feed.latest!
    if (now.phase === 'pushing' && now.round > push.round) void play(latest)
    show()
  }

  function verify(now: Table) {
    if (!expected || now.round <= expected.round) return
    // Later drops add coins and never move any, so the replayed ones must all still be there.
    if (now.round === expected.round + 1 && now.phase === 'open') {
      checks.done++
      if (sameEnd(expected, now)) checks.matched++
      checks.lastRound = now.round
    }
    expected = null
  }

  /** Brings the panels up to date with the feed. */
  function show() {
    table = feed.latest!.table
    log.add(kept)
    kept = []
    draw()
  }

  function changed() {
    if (!feed.latest) return
    const { table: now, bytes } = feed.latest
    kept.push(...(previous ? compare(previous, now, feed.me) : opening(now, feed.me)))
    previous = now
    verify(now)
    stage.show(now, feed.me)
    // Within the round of the push nothing gives the result away: a refilled purse may show at once.
    if (!playing || now.round === table?.round) show()
    if (now.phase === 'pushing' && !playing) void play(bytes)
    if (waiting !== null && now.phase === 'open' && feed.left() > 0) {
      const x = waiting
      waiting = null
      void send(x)
    }
  }

  feed.watch(changed)
  changed()
}

/** Did the chain end up where the replay said it would? */
function sameEnd(push: Push, now: Table): boolean {
  const end = readTable(push.end)
  const there = new Map(now.coins.map(c => [c.id, c]))
  return end.won.every((won, i) => won === now.won[i])
    && end.coins.every(c => { const o = there.get(c.id); return o?.x === c.x && o.y === c.y && o.value === c.value })
}

async function boot() {
  const engine = await Engine.load(fetch('./game.wasm'))
  const local = new URLSearchParams(location.search).has('local')
  start(engine, local ? new LocalFeed(engine) : await connect(engine))
}

boot().catch((error: unknown) => {
  console.error(error)
  root.render(
    <div className="wait" role="alert">
      <p>The table on Solana does not answer right now.</p>
      <p><a href="">Try again</a> or <a href="?local">play on a table inside this page</a>: the same rules, no chain.</p>
    </div>,
  )
})
