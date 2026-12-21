import type { CSSProperties } from 'react'
import { seatOf, type Table } from '../game/index.ts'
import { CoinMark, colours, MiniKey, Out, Player, slotsOf, txLink } from './marks.tsx'
import { column } from './money.ts'
import type { Entry, Pushed } from './types.ts'

/** The height of the chart in coins, the same for every push: only a rare one is taller. */
const SCALE = 30

/** What the last push took over the edge, slot by slot, against what each slot brings on average: the reason to own one. */
export function Falls({ table, pushes, me }: { table: Table; pushes: Pushed[]; me: string }) {
  const most = Math.max(SCALE, ...table.won)
  const total = table.won.reduce((sum, n) => sum + n, 0)
  const pushing = table.phase === 'pushing'
  const mean = (slot: number) => pushes.reduce((sum, p) => sum + p.won[slot]!, 0) / pushes.length
  return (
    <section className="falls panel" aria-labelledby="falls">
      <h2 id="falls">{pushing ? 'This push' : 'Last push'} <span>{total ? `worth ${total}` : pushing ? '' : 'nothing fell'}</span></h2>
      <ol className="well">
        {table.slots.map(({ owner }, i) => (
          <li key={i} style={{ ...colours(owner, me), '--worth': table.won[i]! / most, '--mean': pushes.length ? mean(i) / most : 0 } as CSSProperties}
            aria-label={`Slot ${i + 1}: worth ${table.won[i]}${pushes.length > 1 ? `, ${mean(i).toFixed(1)} on average` : ''}`}>
            {pushes.length > 1 && <s />}<i />{table.won[i]! > 0 && <b>{table.won[i]}</b>}
          </li>
        ))}
      </ol>
      <p className="keys" aria-hidden="true">{table.slots.map(({ owner }, i) => <MiniKey key={i} slot={i} owner={owner} me={me} />)}</p>
      <p className="note">{pushes.length > 1 ? <><s /> the average of {pushes.length} pushes</> : 'Worth in coins, past each slot'}</p>
    </section>
  )
}

export function Activity({ log, me }: { log: Entry[]; me: string }) {
  return (
    <section className="activity panel" aria-labelledby="activity">
      <h2 id="activity">Activity</h2>
      <ul tabIndex={0} aria-labelledby="activity">
        {log.map(({ id, kind, who, slot, text, signature }) => (
          <li key={id} data-kind={kind}>
            {slot !== undefined ? <MiniKey slot={slot} owner={kind === 'lost' ? null : who ?? null} me={me} /> : kind === 'push' ? <i className="pusher" /> : <CoinMark />}
            <span>{who && <Player of={who} me={me} />} {text}</span>
            {signature && <Out to={txLink(signature)}>tx</Out>}
          </li>
        ))}
      </ul>
    </section>
  )
}

const SHOWN = 5

export function Players({ table, me }: { table: Table; me: string }) {
  const ranked = table.seats.toSorted((a, b) => b.cents - a.cents)
  const top = ranked.slice(0, SHOWN)
  const mine = seatOf(table, me)
  if (mine && !top.includes(mine)) top[SHOWN - 1] = mine
  return (
    <section className="players panel" aria-labelledby="players">
      <h2 id="players">Players <span>{table.seats.length} at the table</span></h2>
      {!top.length && <p className="note">Nobody is seated here yet.</p>}
      <ol>
        {top.map(({ key, cents }) => (
          <li key={key}>
            <span className="rank">{ranked.findIndex(s => s.key === key) + 1}</span>
            <Player of={key} me={me} />
            <span className="slots">{slotsOf(table.slots, key).map(i => <MiniKey key={i} slot={i} owner={key} me={me} />)}</span>
            <span className="cents">{column(cents)}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}
