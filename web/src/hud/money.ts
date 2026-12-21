import { COIN } from '../game/index.ts'

export { coins } from '../game/index.ts'

/** The same with a fixed decimal, for columns of numbers. */
export const column = (cents: number) =>
  (cents / COIN).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** To the cent, for sums that have to add up on paper. */
export const exact = (cents: number) => (cents / COIN).toLocaleString('en-US', { minimumFractionDigits: 2 })

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Slots by the numbers they carry on the machine: "slot 3", "slots 1, 4 and 6". */
export function list(word: string, slots: number[]): string {
  const [last, ...rest] = slots.map(i => i + 1).reverse()
  return rest.length ? `${word}s ${rest.reverse().join(', ')} and ${last}` : `${word} ${last}`
}
