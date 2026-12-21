// The small things that recur all over the page: coins, keys, players, links.

import type { CSSProperties, ReactNode } from 'react'
import { INK, nameOf, plastic, printOn, type Slot } from '../game/index.ts'

/** The coins as they lie on the shelf: rim, face, print. */
const COINS: Record<number, [string, string, string]> = { 1: ['#fffdf8', '#e9e4da', INK], 5: ['#ffc21a', '#ffd75e', INK], 20: ['#1746e0', '#2f62ff', '#ffffff'] }

export function CoinMark({ value = 1 }: { value?: number }) {
  const [rim, face, print] = COINS[value] ?? COINS[1]!
  return (
    <svg className="coin" viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="15.5" fill={rim} stroke="#1d1e2238" />
      <circle cx="16" cy="16" r="11.6" fill={face} />
      <path d="M5.2 13.6a11.1 11.1 0 0 1 21.6 0" fill="none" stroke="#1d1e22" strokeOpacity=".16" strokeWidth="1.2" />
      <text x="16" y={value > 9 ? 21.6 : 22.4} textAnchor="middle" fontSize={value > 9 ? 15 : 18} fontWeight="800" fill={print}>{value}</text>
    </svg>
  )
}

/** The colours of a player as style variables: `--c` the plastic, `--on` what is printed on it. */
export const colours = (owner: string | null, me: string) => {
  const c = plastic(owner, me)
  return { '--c': c, '--on': printOn(c) } as CSSProperties
}

/** The key of a slot, as small as a letter. */
export const MiniKey = ({ slot, owner, me }: { slot: number; owner: string | null; me: string }) => (
  <span className="mini" style={colours(owner, me)} title={`Slot ${slot + 1}`}>{slot + 1}</span>
)

export const Player = ({ of, me }: { of: string; me: string }) => (
  <span className="player" style={colours(of, me)}>{of === me ? <b className="you">you</b> : <><i /><b>{nameOf(of)}</b></>}</span>
)

/** The numbers of all slots of a player. */
export const slotsOf = (slots: Slot[], key: string) => slots.flatMap((s, i) => (s.owner === key ? [i] : []))

const ROLLUP = 'cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app'
/** A transaction of the rollup in Solana's explorer. */
export const txLink = (signature: string) => `https://explorer.solana.com/tx/${signature}?${ROLLUP}`
export const PROGRAM_LINK = 'https://explorer.solana.com/address/BAe9HAkdxZoCN3eSdhGJK7TkVdbrup9UhGjwRHRvtFtE?cluster=devnet'

export const Out = ({ to, children }: { to: string; children: ReactNode }) => (
  <a className="out" href={to} target="_blank" rel="noreferrer">{children}
    <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 8l6-6M3.4 2H8v4.6" /></svg>
  </a>
)
