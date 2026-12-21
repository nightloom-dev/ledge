import { useState } from 'react'
import { COIN, seatOf, type Cash, type CashWallet } from '../game/index.ts'
import type { HudProps } from './types.ts'

/** One coin of a cash table is 0.001 SOL. */
export const sol = (cents: number) => `${(cents / COIN / 1000).toLocaleString('en-US', { maximumFractionDigits: 5 })} SOL`

const PLAIN = { paying: 'Taking your seat…', leaving: 'Bringing your coins back…' }

/** The way in and out of a table that is played for SOL. */
export function CashPanel({ table, feed: { me }, cash }: Pick<HudProps, 'table' | 'feed'> & { cash: Cash }) {
  const [amount, setAmount] = useState(50)
  const [failed, setFailed] = useState<string | null>(null)
  const seat = seatOf(table, me)
  const inside = seat !== undefined || cash.step === 'left'

  const run = (wallet: CashWallet) => {
    setFailed(null)
    void (inside ? cash.payOut(wallet) : cash.payIn(wallet, amount))
      .catch(() => setFailed('That did not go through. Is the wallet on devnet, with enough SOL?'))
  }

  if (cash.step === 'paying' || cash.step === 'leaving') return <p className="note" role="status">{PLAIN[cash.step]}</p>
  return (
    <div className="cash">
      <p className="note">
        {cash.step === 'left' ? 'Your coins have left the table. Collect them with your wallet.'
          : seat ? `Worth ${sol(seat.cents)} on devnet.`
          : 'One coin is 0.001 devnet SOL. Your wallet signs to sit down and to leave, and never in between.'}
      </p>
      {!inside && (
        <label>Take <input type="number" inputMode="numeric" min={1} max={10_000} value={amount} onChange={e => setAmount(Math.min(10_000, Math.max(1, Math.round(e.target.valueAsNumber) || 1)))} /> coins for {sol(amount * COIN)}</label>
      )}
      {cash.wallets.map(wallet => (
        <button key={wallet.name} className="act" onClick={() => run(wallet)}>
          <img src={wallet.icon} alt="" />{inside ? `Cash out to ${wallet.name}` : `Pay with ${wallet.name}`}
        </button>
      ))}
      {!cash.wallets.length && <p className="note"><b>No Solana wallet in this browser.</b> The free table needs none.</p>}
      {failed && <p className="refused" role="alert">{failed}</p>}
    </div>
  )
}

/** Between the free table and the one for SOL. */
export const Tables = ({ practice }: { practice: boolean }) => (
  <nav className="tables" aria-label="Tables">
    <a href="./" aria-current={practice ? 'page' : undefined}>Free coins</a>
    <a href="?table=2" aria-current={practice ? undefined : 'page'}>Devnet SOL</a>
  </nav>
)
