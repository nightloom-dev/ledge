import { useEffect, useReducer, useRef } from 'react'
import { COIN, PUSH_STEPS, seatOf, type Phase } from '../game/index.ts'
import { hint } from './hint.ts'
import { CoinMark } from './marks.tsx'
import { coins } from './money.ts'
import type { HudProps } from './types.ts'

const PHASES: [Phase, string][] = [['open', 'Trade'], ['drawing', 'Draw'], ['pushing', 'Push']]

type ClockProps = Pick<HudProps, 'table' | 'feed'>

function Clock({ table, feed }: ClockProps) {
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
  const title = { open: `${Math.ceil(left / 1000)} s left to trade`, drawing: 'Drawing the push', pushing: 'Pushing' }[phase]

  return (
    <div className="clock">
      <p><strong>{title}</strong> <span>Round {table.round + 1}</span></p>
      <ol>
        {PHASES.map(([p, label], i) => (
          <li key={p} data-phase={p} aria-current={i === now ? 'step' : undefined}>
            <span className="track"><i style={{ transform: `scaleX(${i < now ? 1 : i > now ? 0 : Math.min(1, Math.max(0, share))})` }} /></span>
            {label}
          </li>
        ))}
      </ol>
    </div>
  )
}

export function RoundBar(props: HudProps) {
  const { table, feed: { me }, waiting, notice, onDrop, onRefill } = props
  const seat = seatOf(table, me)
  const broke = seat !== undefined && seat.cents < COIN
  const owns = table.slots.some(s => s.owner === me)
  const { text, offer } = hint(table, me, waiting)
  return (
    <footer className="bar sign">
      <Clock table={table} feed={props.feed} />
      <div className="hint">
        <p>{text} {offer && <button onClick={() => props.onChoose(offer.slot)}>Buy slot {offer.slot + 1} for {coins(offer.price)}</button>}</p>
        {notice && props.chosen === null && <p className="refused" role="alert">{notice}</p>}
      </div>
      {broke && !owns && table.practice
        ? <button className="main" onClick={onRefill}>Take 20 more</button>
        : (
          <button className="main" onClick={() => onDrop()} disabled={broke || waiting || (!seat && !table.practice)}>
            {waiting ? 'Waiting to open' : 'Drop a coin'}
            <small><CoinMark /> 1 coin <kbd>Space</kbd></small>
          </button>
        )}
    </footer>
  )
}
