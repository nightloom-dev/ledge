import { nameOf, rentOf } from '../game/index.ts'
import { CashPanel, Tables } from './cash.tsx'
import { Counter } from './counter.tsx'
import { purseOf } from './hint.ts'
import { CoinMark, colours, MiniKey, slotsOf } from './marks.tsx'
import { coins } from './money.ts'
import type { HudProps } from './types.ts'

/** The coins of the player. It jumps when a slot has paid. */
export function Amount({ table, feed: { me }, moment }: Pick<HudProps, 'table' | 'feed' | 'moment'>) {
  const won = moment?.kind === 'won' ? moment : null
  return (
    <p className="amount well" key={won?.id} data-won={won ? '' : undefined}>
      <CoinMark /><Counter cents={purseOf(table, me)} />
      {won && <b className="gain">+{won.coins}</b>}
    </p>
  )
}

export function Purse({ table, feed, moment }: Pick<HudProps, 'table' | 'feed' | 'moment'>) {
  const { me, cash } = feed
  const mine = slotsOf(table.slots, me)
  const seated = table.seats.some(s => s.key === me)
  const sum = (of: (slot: (typeof table.slots)[number]) => number) => mine.reduce((all, i) => all + of(table.slots[i]!), 0)
  return (
    <section className="purse panel" aria-label="Your purse">
      <h2>Your purse <span className="tag" style={colours(me, me)}>{nameOf(me)}</span></h2>
      <Amount table={table} feed={feed} moment={moment} />
      {mine.length > 0
        ? (
          <dl>
            <div><dt>{mine.length > 1 ? 'your slots' : 'your slot'}</dt><dd>{mine.map(i => <MiniKey key={i} slot={i} owner={me} me={me} />)}</dd></div>
            <div><dt>earned</dt><dd>{coins(sum(s => s.earned))}</dd></div>
            <div><dt>rent a round</dt><dd>{coins(sum(s => rentOf(s.price)))}</dd></div>
          </dl>
        )
        : table.practice && <p className="note">{seated ? 'You own no slot yet. Press a key at the edge to buy one.' : 'Free coins, no wallet. Your first move takes a seat at the table.'}</p>}
      {cash && <CashPanel table={table} feed={feed} cash={cash} />}
      <Tables practice={table.practice} />
    </section>
  )
}
