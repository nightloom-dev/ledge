import { useEffect, useRef, useState } from 'react'
import { colourOf, nameOf } from '../game/index.ts'
import { column } from './money.ts'

export const CoinMark = () => (
  <svg className="coin" viewBox="0 0 16 16" aria-hidden="true">
    <circle cx="8" cy="8" r="7.5" fill="var(--brass)" />
    <circle cx="8" cy="8" r="5" fill="none" stroke="var(--brass-dark)" strokeWidth="1.4" />
  </svg>
)

export const Player = ({ of, me }: { of: string; me: string }) => (
  <span className="player">
    <i style={{ background: colourOf(of) }} />
    {of === me ? <b className="you">you</b> : <b>{nameOf(of)}</b>}
  </span>
)

/** A transaction of the rollup in Solana's explorer. */
export const txLink = (signature: string) =>
  `https://explorer.solana.com/tx/${signature}?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app`

const ROLL_MS = 280

/** An amount that counts up or down to its new value. */
export function Rolling({ cents }: { cents: number }) {
  const [shown, setShown] = useState(cents)
  const from = useRef(cents)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { from.current = cents; setShown(cents); return }
    const [start, began] = [from.current, performance.now()]
    let frame = requestAnimationFrame(function roll(now) {
      const share = Math.min(1, Math.max(0, now - began) / ROLL_MS)
      from.current = start + (cents - start) * (1 - (1 - share) ** 3)
      setShown(from.current)
      if (share < 1) frame = requestAnimationFrame(roll)
    })
    return () => cancelAnimationFrame(frame)
  }, [cents])
  return <>{column(shown)}</>
}
