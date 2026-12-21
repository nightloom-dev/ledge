// Wires the four parts together: the feed brings tables, the stage plays pushes, the hud shows the rest.

import { createRoot } from 'react-dom/client'
import { connect } from './chain/index.ts'
import { Engine, LocalFeed, readTable, type Feed, type Push, type Table } from './game/index.ts'
import { compare, holders, isLate, type News } from './hud/compare.ts'
import { dropSpot } from './hud/hint.ts'
import { Hud } from './hud/index.tsx'
import { Log } from './hud/log.ts'
import { Moves } from './hud/moves.ts'
import type { Entry, EntryKind, Links, Offer, Pushed, Sent, Waiting } from './hud/types.ts'
import { NoAnswer, SettingUp } from './hud/wait.tsx'
import { createStage } from './stage/index.ts'

const root = createRoot(document.getElementById('hud')!)

/** A move sent later than this before the deadline would arrive after it. */
const LATE_MS = 150
/** How long the first table may take before the page offers another way to play. */
const PATIENCE_MS = 9000
/** How long news about the player and receipts stay in sight. */
const [MOMENT_MS, RECEIPT_MS] = [4200, 2600]
const PUSHES_KEPT = 24
/** What the player is told about in the console, beside a slot that was bought from them. */
const TELLING = new Set<EntryKind>(['won', 'lost', 'buy', 'price'])

function start(engine: Engine, feed: Feed) {
  const log = new Log(feed.me)
  /** The table on show; a push holds it back until the last coin has landed. */
  let table: Table | null = null
  let previous: Table | null = null
  let heard = performance.now()
  let chosen: number | null = null
  let notice: string | null = null
  let moment: Entry | null = null
  let receipt: Sent | null = null
  let waiting: Waiting = {}
  let flying = 0
  let playing = false
  let muted = false
  let pushes: Pushed[] = []
  const links = new Map<number, Links>()
  /** News and results that would give away a push which is still playing. */
  let kept: News[] = []
  let over: Pushed[] = []
  let expected: Push | null = null

  feed.onKept = (move, sent) => {
    if (!sent.ok || !feed.latest) return
    // The push that has just ended, or the one on its way.
    const { round, phase } = feed.latest.table
    const push = move === 'tick' && phase === 'open' ? round : round + 1
    const known = links.get(push) ?? { steps: 0 }
    links.set(push, move === 'tick' ? { ...known, push: sent.signature, steps: known.steps + 1 } : { ...known, draw: sent.signature })
  }

  const moves = new Moves(feed, {
    flying: change => { flying += change; draw() },
    sent: move => {
      notice = null
      receipt = move
      if (move.kind === 'buy' || move.kind === 'price') choose(null)
      if (move.signature !== 'local') log.sign(move)
      setTimeout(() => { if (receipt === move) { receipt = null; draw() } }, RECEIPT_MS)
      draw()
    },
    refused: why => { notice = why; draw() },
  })

  const stage = createStage(document.getElementById('machine')!, { aim() {}, drop, slot: choose })

  function draw() {
    if (!table) return
    root.render(
      <Hud
        feed={feed} table={table} heard={heard} chosen={chosen}
        notice={notice} moment={moment} receipt={receipt} waiting={waiting} flying={flying}
        log={log.entries} pushes={pushes} links={links}
        muted={muted} onMute={() => { muted = !muted; stage.mute(muted); draw() }}
        onChoose={choose} onDrop={drop} onRefill={() => void moves.join()}
        onBuy={buy} onReprice={(slot, ask) => moves.reprice(slot, ask)}
        onCancel={() => { waiting = { ...waiting, buy: undefined }; draw() }}
      />,
    )
  }

  function choose(slot: number | null) {
    chosen = slot
    notice = null
    stage.choose(slot)
    draw()
  }

  const inTime = () => feed.latest!.table.phase === 'open' && feed.left() > LATE_MS

  function drop(x = dropSpot(feed.latest!.table, feed.me)) {
    if (inTime()) void send({ drop: x })
    else waiting = { ...waiting, drop: x }
    draw()
  }

  function buy(offer: Offer): Promise<unknown> {
    if (inTime()) return send({ buy: offer })
    waiting = { ...waiting, buy: offer }
    choose(null)
    return Promise.resolve()
  }

  /** Whatever comes too late for this round goes into the next one. */
  async function send(move: Waiting) {
    const tries = [move.buy && moves.buy(move.buy), move.drop !== undefined && moves.drop(move.drop)]
    const [bought, dropped] = await Promise.all(tries)
    const late = (receipt: typeof bought) => receipt && !receipt.ok && receipt.reason === 'closed'
    if (!late(bought) && !late(dropped)) return
    waiting = { ...waiting, ...(late(bought) && { buy: move.buy }), ...(late(dropped) && { drop: move.drop }) }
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

  /** Notes what a push brought once the table shows its result. */
  function settle(now: Table) {
    if (now.phase === 'pushing' || !now.round || previous?.round === now.round) return
    const replayed = expected?.round === now.round - 1 && now.phase === 'open' ? expected : null
    over.push({ round: now.round, won: now.won, check: replayed && checkEnd(replayed, now) })
    expected = null
  }

  /** Brings the panels up to date with the feed. */
  function show() {
    table = feed.latest!.table
    log.add(kept)
    // The latest news about the player: a slot they own has paid, was bought or was lost.
    const mine = log.entries.slice(0, kept.length).find(e => e.from === feed.me || (e.who === feed.me && TELLING.has(e.kind)))
    if (mine) {
      moment = mine
      setTimeout(() => { if (moment === mine) { moment = null; draw() } }, MOMENT_MS)
    }
    pushes = [...over.reverse(), ...pushes].slice(0, PUSHES_KEPT)
    kept = []
    over = []
    draw()
  }

  function changed() {
    heard = performance.now()
    if (!feed.latest) return
    const { table: now, bytes } = feed.latest
    if (previous && isLate(now, previous)) return
    kept.push(...(previous ? compare(previous, now, feed.me) : holders(now, feed.me)))
    settle(now)
    previous = now
    stage.show(now, feed.me)
    // Within the round of the push nothing gives the result away: a refilled purse may show at once.
    if (!playing || now.round === table?.round) show()
    // A push that has been played here to its end may still be ticking on the chain: it must not start over, nor be checked from there.
    if (now.phase === 'pushing' && !playing && expected?.round !== now.round) void play(bytes)
    if ((waiting.buy || waiting.drop !== undefined) && inTime()) {
      const queued = waiting
      waiting = {}
      void send(queued)
    }
  }

  setTimeout(() => { if (!table) root.render(<NoAnswer />) }, PATIENCE_MS)
  feed.watch(changed)
  changed()
}

/** Compares the place and value of every replayed coin, and what fell past every slot, with the table on the chain. */
function checkEnd(push: Push, now: Table) {
  const end = readTable(push.end)
  const there = new Map(now.coins.map(c => [c.id, c]))
  // Later drops add coins and never move any, so the replayed ones must all still be there.
  const ok = end.won.every((won, i) => won === now.won[i])
    && end.coins.every(c => { const o = there.get(c.id); return o?.x === c.x && o.y === c.y && o.value === c.value })
  return { coins: end.coins.length, ok }
}

async function boot() {
  root.render(<SettingUp />)
  const engine = await Engine.load(fetch('./game.wasm'))
  const local = new URLSearchParams(location.search).has('local')
  start(engine, local ? new LocalFeed(engine) : await connect(engine))
}

boot().catch((error: unknown) => {
  console.error(error)
  root.render(<NoAnswer />)
})
