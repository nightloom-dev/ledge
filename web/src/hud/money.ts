import { COIN } from '../game/index.ts'

/** Cents as coins: 640 is "6.4", 2000 is "20", 26 is "0.26". */
export function coins(cents: number): string {
  const amount = cents / COIN
  const digits = cents > 0 && cents < COIN ? 2 : 1
  return amount.toLocaleString('en-US', { maximumFractionDigits: digits })
}

/** The same with a fixed decimal, for columns of numbers. */
export const column = (cents: number) =>
  (cents / COIN).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** To the cent, for sums that have to add up on paper. */
export const exact = (cents: number) => (cents / COIN).toLocaleString('en-US', { minimumFractionDigits: 2 })

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
