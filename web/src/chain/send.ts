// One transaction on the rollup: sign, send, wait for the answer.

import { getBase58Decoder } from '@solana/kit'
import type { Receipt } from '../game/feed.ts'
import { ComputeBudgetProgram, reasonOf, Transaction, type Connection, type Keypair, type TransactionInstruction } from './moves.ts'

const LIMIT_MS = 5000
/** Asked for by every transaction: a push step was seen to take over 400 000, the limit is 1 400 000, and it costs nothing here. */
const UNITS = 1_300_000
/** The rollup takes a blockhash for about a minute. */
const BLOCKHASH_MS = 10_000

export class Sender {
  #blockhash: Promise<Awaited<ReturnType<Connection['getLatestBlockhash']>>['blockhash']> | null = null
  #blockhashAt = 0
  /** Tells equal moves apart: without it the second one has the same signature and is dropped. */
  #nonce = Math.floor(Math.random() * 100_000)

  async send(connection: Connection, key: Keypair, moves: TransactionInstruction[]): Promise<Receipt> {
    if (globalThis.navigator?.onLine === false) return { ok: false, reason: 'offline' }
    const start = performance.now()
    try {
      const units = UNITS + (this.#nonce++ % 100_000)
      const transaction = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units }), ...moves)
      transaction.feePayer = key.publicKey
      transaction.recentBlockhash = await within(LIMIT_MS, this.#recent(connection))
      await transaction.sign(key)
      const signature = getBase58Decoder().decode(transaction.signature!) as string
      // We signed it a moment ago: checking our own signature again costs tens of milliseconds.
      const error = await confirm(connection, signature, await transaction.serialize({ verifySignatures: false }))
      if (error) return { ok: false, reason: reasonOf(error) }
      return { ok: true, signature, ms: Math.round(performance.now() - start) }
    } catch {
      this.#blockhash = null
      return { ok: false, reason: 'offline' }
    }
  }

  #recent(connection: Connection) {
    if (!this.#blockhash || performance.now() - this.#blockhashAt > BLOCKHASH_MS) {
      this.#blockhashAt = performance.now()
      this.#blockhash = connection.getLatestBlockhash('processed').then(latest => latest.blockhash)
    }
    return this.#blockhash
  }
}

/** Sends and resolves with the transaction's error or null. Listens first, asks now and then in case the socket is gone. */
function confirm(connection: Connection, signature: string, raw: Uint8Array): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let over = false
    const end = (then: () => void, heard = false) => {
      if (over) return
      over = true
      clearInterval(poll)
      clearTimeout(limit)
      // A subscription that has spoken removes itself.
      if (!heard) connection.removeSignatureListener(id).catch(() => {})
      then()
    }
    const id = connection.onSignature(signature as Parameters<Connection['onSignature']>[0], result => end(() => resolve(result.err), true), 'processed')
    const ask = async () => {
      const answer = await connection.getSignatureStatuses([signature as Parameters<Connection['onSignature']>[0]]).catch(() => null)
      const status = answer?.value[0]
      if (status) end(() => resolve(status.err))
    }
    const poll = setInterval(ask, 150)
    const limit = setTimeout(() => end(() => reject(new Error('no answer'))), LIMIT_MS)
    // The socket can miss a transaction that lands before the subscription does: ask as soon as it has arrived.
    connection.sendRawTransaction(raw, { skipPreflight: true }).then(ask, error => end(() => reject(error)))
  })
}

export function within<T>(ms: number, promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('no answer')), ms) })
  return Promise.race([promise, late]).finally(() => clearTimeout(timer))
}
