import { colourOf, nameOf, rentOf, seatOf } from '../game/index.ts'
import { CashPanel, Tables } from './cash.tsx'
import { GIFT } from './compare.ts'
import { CoinMark, Rolling } from './marks.tsx'
import { coins, plural } from './money.ts'
import type { HudProps } from './types.ts'

export function Purse({ table, feed }: Pick<HudProps, 'table' | 'feed'>) {
  const { me, cash } = feed
  const seat = seatOf(table, me)
  const mine = table.slots.filter(s => s.owner === me)
  const earned = mine.reduce((sum, s) => sum + s.earned, 0)
  const rent = mine.reduce((sum, s) => sum + rentOf(s.price), 0)
  return (
    <section className="purse sign" aria-label="Your purse">
      <h2>Your purse <span className="name"><i style={{ background: colourOf(me) }} />{nameOf(me)}</span></h2>
      <p className="amount"><CoinMark /><Rolling cents={seat?.cents ?? (table.practice ? GIFT : 0)} /></p>
      {mine.length > 0 && <p className="note rent">Rent {coins(rent)} a round</p>}
      <p className="note">
        {!seat && table.practice && <>Free coins, no wallet needed.<br />Your first move takes a seat.</>}
        {seat && !mine.length && <>You own no slot yet.<br />Pick a plate at the edge to buy one.</>}
        {mine.length > 0 && `${plural(mine.length, 'slot')}, earned ${coins(earned)} so far`}
      </p>
      {cash && <CashPanel table={table} feed={feed} cash={cash} />}
      <Tables practice={table.practice} />
    </section>
  )
}
