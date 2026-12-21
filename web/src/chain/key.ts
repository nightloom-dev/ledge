// The player is a key made in this browser. It holds no SOL: moves on the rollup are free.

import { hex } from '../game/table.ts'
import { Keypair } from './moves.ts'

const NAME = 'ledge.key'

/** The same player on every visit; a new one each time where storage is not allowed. */
export function playerKey(): Promise<Keypair> {
  let saved: string | null = null
  try { saved = localStorage.getItem(NAME) } catch { /* private mode */ }
  const seed = saved && /^[0-9a-f]{64}$/.test(saved)
    ? Uint8Array.from(saved.match(/../g)!, byte => parseInt(byte, 16))
    : crypto.getRandomValues(new Uint8Array(32))
  try { localStorage.setItem(NAME, hex(seed)) } catch { /* private mode */ }
  return Keypair.fromSeed(seed)
}
