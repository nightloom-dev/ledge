import { useState, type FormEvent } from 'react'
import { COIN, nameOf, rentOf, seatOf } from '../game/index.ts'
import { GIFT } from './compare.ts'
import { atEdge } from './hint.ts'
import { CoinMark, Player } from './marks.tsx'
import { coins, plural } from './money.ts'
import type { HudProps } from './types.ts'

const [LOWEST, HIGHEST, STEP] = [COIN, 10_000 * COIN, 50]

/** Everything about one slot, and the form to buy it or to change its price. */
export function SlotPanel({ slot, table, feed, notice, onChoose, onBuy, onReprice }: HudProps & { slot: number }) {
  const { me } = feed
  const { price, owner, earned } = table.slots[slot]!
  const mine = owner === me
  const [chosen, setAsk] = useState<number | null>(null)
  const ask = chosen ?? (mine ? price : Math.max(2 * COIN, Math.ceil((price * 1.25) / STEP) * STEP))

  const [sending, setSending] = useState(false)
  const purse = seatOf(table, me)?.cents ?? (table.practice ? GIFT : 0)
  const open = table.phase === 'open'
  const legal = ask >= LOWEST && ask <= HIGHEST
  const poor = !mine && purse < price
  const front = atEdge(table, slot)
  const worth = front.reduce((sum, c) => sum + c.value, 0)

  /** How many rounds of rent the player can pay out of the purse. */
  const rounds = Math.floor((purse - (mine ? 0 : price)) / rentOf(ask))

  const send = (event: FormEvent) => {
    event.preventDefault()
    setSending(true)
    void (mine ? onReprice(slot, ask) : onBuy(slot, price, ask)).then(() => { setSending(false); setAsk(null) })
  }
  const nudge = (by: number) => setAsk(Math.min(HIGHEST, Math.max(LOWEST, ask + by)))

  return (
    <section className="slot sign" aria-label={`Slot ${slot + 1}`}>
      <header>
        <h2>Slot {slot + 1}</h2>
        {owner ? <Player of={owner} me={me} /> : <span className="free">no owner</span>}
        <button className="close" onClick={() => onChoose(null)} aria-label="Close">
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" /></svg>
        </button>
      </header>
      <dl>
        <div className="price"><dt>{mine ? 'You ask' : 'Asks'}</dt><dd><CoinMark />{coins(price)}</dd></div>
        <div><dt>Rent at this price</dt><dd>{coins(rentOf(price))} a round</dd></div>
        {owner && <div><dt>Earned by {mine ? 'you' : nameOf(owner)}</dt><dd>{coins(earned)}</dd></div>}
        <div><dt>At the edge now</dt><dd>{front.length ? `${plural(front.length, 'coin')} worth ${worth}` : 'nothing'}</dd></div>
      </dl>
      <form onSubmit={send}>
        <label htmlFor="ask">{mine ? 'New asking price' : 'Then you ask'}</label>
        <div className="stepper">
          <button type="button" onClick={() => nudge(-STEP)} aria-label="Lower">−</button>
          <input id="ask" type="number" inputMode="decimal" min={LOWEST / COIN} max={HIGHEST / COIN} step={0.1}
            value={ask / COIN} onChange={e => setAsk(Math.round(e.target.valueAsNumber * COIN) || 0)} />
          <button type="button" onClick={() => nudge(STEP)} aria-label="Higher">+</button>
        </div>
        <p className="note">
          {legal ? <>You pay <b>{coins(rentOf(ask))}</b> rent a round. Anyone may buy it from you for {coins(ask)}.{!poor && rounds < 10 && <b> Your purse covers {plural(rounds, 'round')}.</b>}</> : 'Between 1 and 10,000 coins.'}
        </p>
        <button className="act" disabled={!open || sending || !legal || poor || (mine && ask === price)}>
          {!open ? 'Opens after this push' : sending ? 'Sending…' : poor ? `You have ${coins(purse)}` : mine ? `Ask ${coins(ask)}` : `Buy for ${coins(price)}`}
        </button>
        {notice && <p className="refused" role="alert">{notice}</p>}
      </form>
    </section>
  )
}
