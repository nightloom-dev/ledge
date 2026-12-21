// The console under the machine: how long there is to trade, what is worth doing, and the main button.

import { useEffect, useReducer, useRef, useState, type CSSProperties } from 'react'
import { COIN, nameOf, PUSH_STEPS, seatOf, type Phase } from '../game/index.ts'
import { isOutside, outside, WayIn } from './cash.tsx'
import { feeOf } from './compare.ts'
import { Drums } from './counter.tsx'
import { hint, purseOf } from './hint.ts'
import { CoinMark, colours } from './marks.tsx'
import { coins } from './money.ts'
import { SlotPanel } from './slot.tsx'
import type { HudProps } from './types.ts'

/** Each phase, its name and its part of the track. */
const PHASES: [Phase, string, number][] = [['open', 'Trade', 4], ['drawing', 'Draw', 3], ['pushing', 'Push', 3]]
/** Longer than any phase of a table that is alive. */
const QUIET_MS = 11_000
/** The coin on the track is 26 pixels wide: how far it turns, in degrees, while it rolls one tenth of 200 pixels. */
const TURN = (20 / (26 * Math.PI)) * 360

function Clock({ table, feed }: Pick<HudProps, 'table' | 'feed'>) {
  const [, beat] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    const timer = setInterval(beat, 100)
    return () => clearInterval(timer)
  }, [])

  const left = feed.left()
  const phase = table.phase === 'open' && left === 0 ? 'drawing' : table.phase
  const since = useRef({ phase, at: performance.now() })
  if (since.current.phase !== phase) since.current = { phase, at: performance.now() }
  const elapsed = performance.now() - since.current.at

  const share = {
    open: 1 - left / ((table.openSlots * feed.stepMs) / table.stepSlots),
    drawing: 1 - 1 / (1 + elapsed / 600),
    pushing: elapsed / (PUSH_STEPS * feed.stepMs),
  }[phase]
  const now = PHASES.findIndex(([p]) => p === phase)
  const gone = PHASES.slice(0, now).reduce((sum, [, , part]) => sum + part, 0) + PHASES[now]![2] * Math.min(1, Math.max(0, share))
  const seconds = phase === 'open' ? Math.ceil(left / 1000) : 0

  return (
    <div className="clock" data-phase={phase}>
      <span className="counter" aria-hidden="true"><Drums value={seconds} drums={1} /></span>
      <p><strong>{{ open: <><span className="sr">{seconds} </span>{seconds === 1 ? 'second' : 'seconds'} to trade</>, drawing: 'Drawing the push', pushing: 'Pushing' }[phase]}</strong></p>
      <div className="track well"><i style={{ left: `${gone * 10}%`, '--turn': `${gone * TURN}deg` } as CSSProperties}><CoinMark /></i></div>
      <ol>{PHASES.map(([p, label], i) => <li key={p} aria-current={i === now ? 'step' : undefined}>{label}</li>)}</ol>
    </div>
  )
}

/** True once the table has been silent for longer than it can be. */
function useQuiet(heard: number) {
  const [quiet, setQuiet] = useState(false)
  useEffect(() => {
    setQuiet(false)
    const timer = setTimeout(() => setQuiet(true), QUIET_MS)
    return () => clearTimeout(timer)
  }, [heard])
  return quiet
}

/** A key of the machine, offered in a sentence. */
function Offered({ slot, verb, table, feed: { me }, onChoose }: Pick<HudProps, 'table' | 'feed' | 'onChoose'> & { slot: number; verb: string }) {
  const { owner, price } = table.slots[slot]!
  return (
    <button className="key offer" style={colours(owner, me)} onClick={() => onChoose(slot)}>
      {verb} <b><CoinMark />{coins(price)}</b>
    </button>
  )
}

function Tip(props: HudProps) {
  const { table, feed: { me }, waiting, notice, moment, receipt, onCancel } = props
  if (useQuiet(props.heard)) return <p role="alert"><span>No word from the table for a while. Trying to reach it again.</span></p>
  if (notice) return <p className="refused" role="alert"><span>{notice}</span></p>
  if (waiting.buy) {
    return <>
      <p role="status"><span>Buys slot {waiting.buy.slot + 1} when trading opens, for {coins(waiting.buy.max)} at most.</span></p>
      <button className="key offer" onClick={onCancel}>Cancel</button>
    </>
  }
  if (waiting.drop !== undefined) return <p role="status"><span>Your coin drops when trading opens.</span></p>
  if (moment) {
    const { slot = 0, from, who, text } = moment
    const back = from === me && table.slots[slot]!.owner !== me && table.slots[slot]!.price <= purseOf(table, me)
    return <>
      <p role="status" className={moment.kind === 'won' ? 'joy' : undefined}>
        {moment.kind === 'won' && <CoinMark value={moment.coins! >= 20 ? 20 : moment.coins! >= 5 ? 5 : 1} />}
        <span>{who === me ? `You ${text}.` : `${nameOf(who!)} ${text}.`}{from === me && ` ${coins(table.slots[slot]!.paid - feeOf(table.slots[slot]!.paid))} went to your purse.`}
          {receipt?.kind === moment.kind && receipt.signature !== 'local' && ` On chain in ${receipt.ms} ms.`}</span>
      </p>
      {back && <Offered {...props} slot={slot} verb="Buy it back" />}
    </>
  }
  if (isOutside(table, props.feed)) return <p><span>{outside(props.feed.cash)}</span></p>
  const { text, coin, offer } = hint(table, me)
  return <>
    <p>{coin && <CoinMark value={coin} />}<span>{text}</span></p>
    {offer !== undefined && <Offered {...props} slot={offer} verb={`${table.slots[offer]!.owner ? 'Buy' : 'Take'} slot ${offer + 1}`} />}
  </>
}

function Drop({ table, feed, waiting, flying, receipt, onDrop, onRefill }: HudProps) {
  const { me, cash } = feed
  const seat = seatOf(table, me)
  const broke = seat !== undefined && seat.cents < COIN
  const queued = waiting.drop !== undefined
  const small = queued ? 'when trading opens' : flying ? 'Sending' : receipt?.kind === 'drop'
    ? receipt.signature === 'local' ? 'Dropped' : `On chain in ${receipt.ms} ms` : broke ? `you have ${coins(seat.cents)}` : null
  if (isOutside(table, feed)) return <WayIn cash={cash} />
  if (broke && table.practice && !table.slots.some(s => s.owner === me)) return <button className="main" onClick={onRefill}>Take 20 more<small>free coins</small></button>
  return (
    <button className="main" data-down={queued || flying ? '' : undefined} onClick={() => onDrop()} disabled={broke}>
      {queued ? 'Coin is waiting' : 'Drop a coin'}
      <small role="status">{small ?? <><CoinMark /> 1 coin <kbd>Space</kbd></>}</small>
    </button>
  )
}

export function Console(props: HudProps) {
  const { table, feed, chosen } = props
  return (
    <footer className="console panel" data-slot={chosen ?? undefined} style={colours(chosen === null ? null : table.slots[chosen]!.owner, feed.me)}>
      <Clock table={table} feed={feed} />
      {chosen === null ? <><div className="tip"><Tip {...props} /></div><div className="socket"><Drop {...props} /></div></>
        : <SlotPanel key={chosen} slot={chosen} {...props} />}
    </footer>
  )
}
