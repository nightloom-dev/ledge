// The part of the console that belongs to a key: buy the slot, or change what you ask for it.

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { COIN, nameOf, rentOf } from '../game/index.ts'
import { isOutside, WayIn } from './cash.tsx'
import { loweringCosts } from './compare.ts'
import { purseOf } from './hint.ts'
import { CoinMark } from './marks.tsx'
import { coins, plural } from './money.ts'
import type { HudProps } from './types.ts'

const [LOWEST, HIGHEST] = [COIN, 10_000 * COIN]
/** The stops of the slider, in cents: fine where a coin matters, coarse where it does not. */
const STOPS = [[10, 0.5], [30, 1], [100, 5], [300, 20], [1000, 50], [10_000, 500]].reduce<number[]>((stops, [end, step]) => {
  while (stops.at(-1)! < end! * COIN) stops.push(stops.at(-1)! + step! * COIN)
  return stops
}, [LOWEST])
/** The slider ends at the first of these that leaves room above the price. */
const ENDS = [30, 100, 300, 1000, 10_000].map(end => end * COIN)
/** The last stop that is not above this price. */
const stopAt = (cents: number) => Math.max(0, STOPS.findLastIndex(stop => stop <= cents))

const LOOKED_BACK = 10
/** Nobody reads a new price faster than this. */
const TOO_FAST_MS = 600

/** What the slot has brought over the pushes seen here, the latest on the right. */
function Brought({ slot, pushes }: Pick<HudProps, 'pushes'> & { slot: number }) {
  const won = pushes.slice(0, LOOKED_BACK).map(p => p.won[slot]!)
  const most = Math.max(10, ...won)
  const mean = won.reduce((a, b) => a + b, 0) / Math.max(1, won.length)
  return (
    <figure className="brought">
      <figcaption>{won.length ? <>Brought <b>{mean.toFixed(1)}</b> a push</> : 'No push seen yet'}</figcaption>
      <div className="bars well" aria-label={`Worth past this slot, the latest push first: ${won.join(', ')}`} role="img">
        {won.map((n, i) => <span key={pushes[i]!.round}><b>{n || ''}</b><i style={{ height: `${(n / most) * 100}%` }} /></span>)}
        {Array.from({ length: LOOKED_BACK - won.length }, (_, i) => <span key={-i} className="unseen"><i /></span>)}
      </div>
    </figure>
  )
}

export function SlotPanel(props: HudProps & { slot: number }) {
  const { slot, table, feed, notice, pushes, onChoose, onBuy, onReprice } = props
  const { me, cash } = feed
  const { price, owner, paid } = table.slots[slot]!
  const mine = owner === me
  const [typed, setTyped] = useState<number | null>(null)
  const ask = typed ?? (mine ? price : STOPS[stopAt(price * 1.25) + 1] ?? HIGHEST)
  const [sending, setSending] = useState(false)
  /** Who owned the slot when the panel opened. */
  const [seller] = useState(owner)
  /** A price that has just gone up was not the one the player meant to accept. */
  const rose = useRef({ price, at: -Infinity })
  if (rose.current.price !== price) rose.current = { price, at: price > rose.current.price ? performance.now() : -Infinity }

  const slider = useRef<HTMLInputElement>(null)
  useEffect(() => slider.current?.focus({ preventScroll: true }), [])

  const purse = purseOf(table, me)
  const open = table.phase === 'open'
  const legal = ask >= LOWEST && ask <= HIGHEST
  const cost = mine ? loweringCosts(price, ask) : price
  const poor = purse < cost
  const rounds = Math.floor((purse - cost) / Math.max(1, rentOf(ask)))
  const end = STOPS.indexOf(ENDS.find(top => top >= Math.max(price, ask) * 1.3) ?? HIGHEST)

  const send = (event: FormEvent) => {
    event.preventDefault()
    if (performance.now() - rose.current.at < TOO_FAST_MS) return
    setSending(true)
    void (mine ? onReprice(slot, ask) : onBuy({ slot, max: price, ask })).then(() => setSending(false))
  }

  const note = notice ? <p className="refused" role="alert">{notice}</p>
    : !legal ? <p className="refused">Between 1 and 10,000 coins.</p>
    : owner !== seller && !mine ? <p role="status"><b>{owner ? `${nameOf(owner)} has just bought it for ${coins(paid)}.` : 'It has just become free.'}</b></p>
    : mine && cost > 0 ? <p>Lowering costs <b>{coins(cost)}</b> at once.</p>
    : !mine && ask < price ? <p>You would ask less than you pay.</p>
    : !poor && rounds < 10 ? <p>Your purse covers <b>{plural(rounds, 'round')}</b> of rent.</p>
    : <p>Higher: harder to take, dearer to keep.</p>

  return (
    <form className="slot" onSubmit={send} aria-label={`Slot ${slot + 1}`}>
      <header aria-live="polite">
        <h2>Slot {slot + 1}</h2><span>{mine ? 'is yours' : owner ? `belongs to ${nameOf(owner)}` : 'is free'}</span>
        <p><span>{mine ? 'You ask' : 'You pay'}</span> <CoinMark /><b>{coins(price)}</b></p>
        <button type="button" className="close" onClick={() => onChoose(null)} aria-label="Close">
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" /></svg>
        </button>
      </header>
      <Brought slot={slot} pushes={pushes} />
      <div className="ask">
        <label htmlFor="ask">{mine ? 'New price' : 'Then you ask'}</label>
        <p id="rent">Rent <b>{legal ? coins(rentOf(ask)) : '–'}</b><span> a round</span></p>
        <input id="ask" className="well" type="number" inputMode="decimal" min={LOWEST / COIN} max={HIGHEST / COIN} step={0.1} value={ask / COIN || ''}
          aria-describedby="rent" onChange={e => setTyped(Math.round(e.target.valueAsNumber * COIN) || 0)} />
        <input ref={slider} className="slider" type="range" aria-label="Price" min={0} max={end} value={stopAt(ask)} aria-valuetext={`${coins(ask)} coins`}
          style={{ '--at': stopAt(ask) / end } as CSSProperties} onChange={e => setTyped(STOPS[e.target.valueAsNumber]!)} />
        {note}
      </div>
      <div className="socket">
        {isOutside(table, feed) ? <WayIn cash={cash} /> : <button className="main" data-down={sending ? '' : undefined} disabled={!legal || poor || (mine && (ask === price || !open))}>
          {sending ? 'Sending' : poor ? 'Too dear' : mine ? (ask === price ? 'Your price' : `Ask ${coins(ask)}`) : `Buy for ${coins(price)}`}
          <small>{poor ? `you have ${coins(purse)}` : mine && !open ? 'opens after this push' : !open ? 'when trading opens' : mine && ask === price ? 'change it at any time' : <kbd>Enter</kbd>}</small>
        </button>}
      </div>
    </form>
  )
}
