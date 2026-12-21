// Players have no accounts, only keys. A key gives a name and a colour that stay the same for everyone.

const START = ['mo', 'ki', 'ra', 'lu', 'be', 'to', 'na', 'fi', 'du', 'ze', 'pa', 'ho', 'mi', 'vo', 'sa', 'je']
const END = ['ra', 'bo', 'lin', 'ko', 'mi', 'ster', 'na', 'to', 'vi', 'dle', 'sha', 'rik', 'nny', 'lo', 'zo', 'pp']
/** Solid plastic. None of these comes near the orange of the player. */
const COLOURS = ['#a5372f', '#4aa3df', '#d9a11e', '#74a63a', '#d765b0', '#566da3', '#e9ab97', '#0f837a', '#d03f69', '#7d68a8', '#1f8757', '#9a6a4a']

const byte = (key: string, i: number) => parseInt(key.slice(i * 2, i * 2 + 2), 16) || 0

/** The three regulars of `crates/game/src/regulars.rs`. Their keys are plain text: "regular of the house: Mabel". */
const REGULAR = '726567756c6172206f662074686520686f7573653a20'
export const isRegular = (key: string) => key.startsWith(REGULAR)
const regularName = (key: string) => (key.slice(REGULAR.length).match(/../g) ?? []).map(b => String.fromCharCode(parseInt(b, 16))).join('').trim()

export const nameOf = (key: string) => isRegular(key) ? regularName(key) : (START[byte(key, 3) % 16] ?? '') + (END[byte(key, 7) % 16] ?? '') + (byte(key, 11) % 90 + 10)
const colourOf = (key: string) => COLOURS[byte(key, isRegular(key) ? 22 : 5) % COLOURS.length] ?? COLOURS[0]!

export const INK = '#1d1e22'
/** Orange belongs to the player: their slots, their name, the button that drops their coin. */
export const MINE = '#ff5c1c'
/** What a key is made of: white when nobody owns the slot. */
export const plastic = (owner: string | null, me: string) => (owner === null ? '#ffffff' : owner === me ? MINE : colourOf(owner))

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
/** Dark or white print, whichever reads better on this plastic. */
export function printOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const l = 0.2126 * linear((n >> 16) / 255) + 0.7152 * linear(((n >> 8) & 255) / 255) + 0.0722 * linear((n & 255) / 255)
  return l > 0.26 ? INK : '#ffffff'
}
