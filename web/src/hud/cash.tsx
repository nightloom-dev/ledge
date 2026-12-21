import { useRef, useState } from 'react'
import { COIN, seatOf, type Cash, type CashWallet, type Table } from '../game/index.ts'
import type { HudProps } from './types.ts'

/** One coin of a cash table is 0.001 SOL. */
export const sol = (cents: number) => `${(cents / COIN / 1000).toLocaleString('en-US', { maximumFractionDigits: 5 })} SOL`

const [LEAST, MOST] = [1, 10_000]
const BUSY = { paying: 'Taking your seat. This needs a few seconds on Solana.', leaving: 'Bringing your coins back. This needs a few seconds on Solana.' }

/** The way in and out of a table that is played for SOL. */
export function CashPanel({ table, feed: { me }, cash }: Pick<HudProps, 'table' | 'feed'> & { cash: Cash }) {
  const [amount, setAmount] = useState(50)
  const [failed, setFailed] = useState<string | null>(null)
  const seat = seatOf(table, me)
  const inside = seat !== undefined || cash.step === 'left'
  // What the seat was worth when it was last seen. An idle desk without that seat has paid it out.
  const held = useRef(0)
  if (seat) held.current = seat.cents

  const run = (wallet: CashWallet) => {
    setFailed(null)
    void (inside ? cash.payOut(wallet) : cash.payIn(wallet, amount))
      .catch(() => setFailed('That did not go through. Is the wallet on devnet, with enough SOL?'))
  }

  if (cash.step === 'paying' || cash.step === 'leaving') return <p className="note busy" role="status">{BUSY[cash.step]}</p>
  return (
    <div className="cash">
      <p className="note">
        {cash.step === 'left' ? 'Your coins are off the table. Collect them with your wallet.'
          : seat ? `Worth ${sol(seat.cents)} on devnet.`
          : held.current > 0 ? <b>{sol(held.current)} is back in your wallet.</b>
          : 'One coin is 0.001 devnet SOL. Your wallet signs to sit down and to leave, never in between.'}
      </p>
      {!inside && cash.wallets.length > 0 && (
        <label>Take <input className="well" type="number" inputMode="numeric" min={LEAST} max={MOST} value={amount} onChange={e => setAmount(Math.min(MOST, Math.max(LEAST, Math.round(e.target.valueAsNumber) || LEAST)))} /> coins for {sol(amount * COIN)}</label>
      )}
      {cash.wallets.map(wallet => (
        <button key={wallet.name} className="key act" onClick={() => run(wallet)}>
          <img src={wallet.icon} alt="" />{inside ? `Cash out to ${wallet.name}` : `Pay with ${wallet.name}`}
        </button>
      ))}
      {!cash.wallets.length && <p className="note"><b>No Solana wallet in this browser.</b> The free table needs none.</p>}
      {failed && <p className="refused" role="alert">{failed}</p>}
    </div>
  )
}

/** Whether the player has no seat at a cash table, or is just leaving it. */
export const isOutside = (table: Table, { me, cash }: HudProps['feed']) => !table.practice && (!seatOf(table, me) || cash?.step === 'leaving')

/** The main button of someone who watches a cash table without a seat. */
export function WayIn({ cash }: { cash?: Cash }) {
  const step = cash?.step ?? 'idle'
  if (step === 'paying' || step === 'leaving') return <button type="button" className="main" disabled>{step === 'paying' ? 'Sitting down' : 'Cashing out'}<small>a few seconds on Solana</small></button>
  if (!cash?.wallets.length) return <a className="main" href="./">Play for free<small>no wallet needed</small></a>
  const lead = () => {
    const key = document.querySelector<HTMLElement>('.cash .act')
    key?.focus()
    key?.animate([{ transform: 'translateY(-5px)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' })
  }
  return <button type="button" className="main" onClick={lead}>{step === 'left' ? 'Collect coins' : 'Take a seat'}<small>with your wallet</small></button>
}

/** What the console says to them. */
export const outside = (cash?: Cash) => cash?.step === 'left' ? 'Your coins are off the table. Your wallet collects them.'
  : cash?.step === 'paying' ? 'Your coins are on their way to the table.'
  : cash?.step === 'leaving' ? 'Your coins are on their way back to you.'
  : cash?.wallets.length ? 'This table is played for devnet SOL. Take a seat, or watch a push first.'
  : 'This table is played for devnet SOL and needs a Solana wallet. Watch a push, or play the free one.'

/** Between the free table and the one for SOL. */
export const Tables = ({ practice }: { practice: boolean }) => (
  <nav className="tables" aria-label="Tables">
    <a href="./" aria-current={practice ? 'page' : undefined}>Free coins</a>
    <a href="?table=2" aria-current={practice ? undefined : 'page'}>Devnet SOL</a>
  </nav>
)
