import { seatOf, type Table } from '../game/index.ts'
import { Player } from './marks.tsx'
import { column, plural } from './money.ts'
import type { Entry } from './types.ts'

const EXPLORER = '?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app'

export function Activity({ log, me }: { log: Entry[]; me: string }) {
  return (
    <section className="activity" aria-labelledby="activity">
      <h2 id="activity">Activity</h2>
      {log.length === 0 && <p className="note">The first push is on its way.</p>}
      <ul tabIndex={0}>
        {log.map(({ id, kind, who, text, signature }) => (
          <li key={id} data-kind={kind}>
            <span>{who && <Player of={who} me={me} />} {text}</span>
            {signature && <a href={`https://explorer.solana.com/tx/${signature}${EXPLORER}`} target="_blank" rel="noreferrer" aria-label={`Transaction: ${text}`}>tx</a>}
          </li>
        ))}
      </ul>
    </section>
  )
}

const SHOWN = 6

export function Players({ table, me }: { table: Table; me: string }) {
  const ranked = table.seats.toSorted((a, b) => b.cents - a.cents)
  const top = ranked.slice(0, SHOWN)
  const mine = seatOf(table, me)
  if (mine && !top.includes(mine)) top[SHOWN - 1] = mine
  return (
    <section className="players" aria-labelledby="players">
      <h2 id="players">Players <span>{table.seats.length}</span></h2>
      <ol>
        {top.map(({ key, cents }) => {
          const slots = table.slots.filter(s => s.owner === key).length
          return (
            <li key={key}>
              <span className="rank">{ranked.findIndex(s => s.key === key) + 1}</span>
              <Player of={key} me={me} />
              <span className="slots">{slots > 0 && plural(slots, 'slot')}</span>
              <span className="cents">{column(cents)}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
