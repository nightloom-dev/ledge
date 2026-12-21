// A mechanical counter: every digit is a drum, and a drum turns on while the one to its right passes from 9 to 0.

import { useEffect, useRef, useState } from 'react'
import { column } from './money.ts'

const ROLL_MS = 280

/** Follows a number to its next value. */
function useRolling(to: number): number {
  const [shown, setShown] = useState(to)
  const from = useRef(to)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { from.current = to; setShown(to); return }
    const [start, began] = [from.current, performance.now()]
    if (start === to) return
    let frame = requestAnimationFrame(function roll(now) {
      const share = Math.min(1, Math.max(0, now - began) / ROLL_MS)
      from.current = share < 1 ? start + (to - start) * (1 - (1 - share) ** 3) : to
      setShown(from.current)
      if (share < 1) frame = requestAnimationFrame(roll)
    })
    return () => cancelAnimationFrame(frame)
  }, [to])
  return shown
}

/** `value` counts units of the last drum; `drums` is the least number of them, the last `decimals` stand after the point. */
export function Drums({ value, drums, decimals = 0 }: { value: number; drums: number; decimals?: number }) {
  const shown = useRolling(value)
  const count = Math.max(drums, String(Math.max(value, Math.ceil(shown))).length)
  return Array.from({ length: count }, (_, i) => {
    const place = count - 1 - i
    const size = 10 ** place
    const turned = Math.floor(shown / size)
    const part = Math.max(0, (shown % size) + 1 - size)
    return (
      <i key={place} className="drum" data-decimal={place < decimals ? '' : undefined} data-idle={turned === 0 && place > decimals ? '' : undefined}>
        <b style={{ transform: `translateY(${part * -50}%)` }}><u>{turned % 10}</u><u>{(turned + 1) % 10}</u></b>
      </i>
    )
  })
}

/** An amount of coins with one decimal. */
export const Counter = ({ cents }: { cents: number }) => (
  <span className="counter" role="img" aria-label={`${column(cents)} coins`}><Drums value={Math.round(cents / 10)} drums={4} decimals={1} /></span>
)
