// Real money at a cash table. The wallet signs twice: to pay in and to be paid out. In between the key of this page
// plays; cashing out always pays the wallet that paid in.

import type { Cash, CashStep, CashWallet } from '../game/feed.ts'
import * as move from './moves.ts'
import type { Connection, Keypair, PublicKey, TransactionInstruction } from './moves.ts'
import { findWallets } from './wallet.ts'

export const DEVNET = 'https://api.devnet.solana.com'
const LIMIT_MS = 60_000
const PAUSE_MS = 700

const pause = () => new Promise(done => setTimeout(done, PAUSE_MS))

export class CashDesk implements Cash {
  readonly wallets: CashWallet[]
  step: CashStep = 'idle'
  #solana: Connection
  #key: Keypair
  #table: PublicKey
  #changed: () => void
  #onRollup: (instruction: TransactionInstruction) => Promise<{ ok: boolean }>
  #seated: () => boolean

  constructor(key: Keypair, table: PublicKey, on: { changed(): void; rollup(i: TransactionInstruction): Promise<{ ok: boolean }>; seated(): boolean }) {
    this.#solana = new move.Connection(DEVNET, 'confirmed')
    this.#key = key
    this.#table = table
    this.#changed = on.changed
    this.#onRollup = on.rollup
    this.#seated = on.seated
    this.wallets = findWallets(on.changed)
    void this.#resume()
  }

  /** Pays `coins` in and takes a seat. */
  payIn(wallet: CashWallet, coins: number) {
    return this.#do('paying', async () => {
      const { payer, sign } = await this.#open(wallet)
      const [player, table] = [this.#key.publicKey, this.#table]
      await this.#onSolana(payer, sign, [await move.deposit(payer, player, table, coins), await move.delegatePurse(payer, player, table)])
      await this.#sit()
    })
  }

  /** Leaves the table and pays everything out to the wallet that paid in. */
  payOut(wallet: CashWallet) {
    return this.#do('leaving', async () => {
      const { payer, sign } = await this.#open(wallet)
      const purse = await this.#purse()
      if (!purse) return
      if (!purse.home) {
        const { ok } = await this.#onRollup(await move.stand(this.#key.publicKey, this.#table))
        if (!ok) throw new Error('the table does not let go')
        await this.#until(async () => (await this.#purse())?.home)
      }
      await this.#onSolana(payer, sign, [await move.withdraw(purse.wallet, this.#key.publicKey, this.#table)])
    })
  }

  /** A page closed halfway left the money in the purse: go on from there. */
  async #resume() {
    const purse = await this.#purse().catch(() => null)
    if (!purse || this.step !== 'idle') return
    if (purse.home) this.#to('left')
    else if (!this.#seated()) await this.#do('paying', () => this.#sit()).catch(() => undefined)
  }

  async #sit() {
    const sit = await move.sit(this.#key.publicKey, this.#table)
    // The rollup sees a purse a moment after Solana has let go of it.
    await this.#until(async () => this.#seated() || (await this.#onRollup(sit)).ok)
  }

  async #do(step: CashStep, work: () => Promise<void>) {
    if (this.step !== 'idle' && this.step !== 'left') return
    const before = this.step
    this.#to(step)
    try {
      await work()
      this.#to('idle')
    } catch (error) {
      console.warn(error)
      const purse = await this.#purse().catch(() => null)
      // Money in a purse without a seat, as at a full table, can only be collected.
      this.#to(purse && (purse.home || !this.#seated()) ? 'left' : before)
      throw error
    }
  }

  #to(step: CashStep) {
    this.step = step
    this.#changed()
  }

  async #open(wallet: CashWallet) {
    const { publicKey, sign } = await wallet.connect()
    return { payer: new move.PublicKey(publicKey), sign }
  }

  /** `home` once the purse is back from the rollup. */
  async #purse() {
    const account = await this.#solana.getAccountInfo(await move.purseAddress(this.#table, this.#key.publicKey))
    return account && { home: String(account.owner) === String(move.PROGRAM), wallet: move.walletOfPurse(account.data) }
  }

  async #onSolana(payer: PublicKey, sign: (transaction: Uint8Array) => Promise<Uint8Array>, instructions: TransactionInstruction[]) {
    const transaction = new move.Transaction().add(...instructions)
    transaction.feePayer = payer
    transaction.recentBlockhash = (await this.#solana.getLatestBlockhash()).blockhash
    if (instructions.some(i => i.keys.some(k => k.isSigner && k.pubkey.equals(this.#key.publicKey)))) await transaction.partialSign(this.#key)
    const signed = await sign(await transaction.serialize({ requireAllSignatures: false, verifySignatures: false }))
    const signature = await this.#solana.sendRawTransaction(signed)
    await this.#until(async () => {
      const status = (await this.#solana.getSignatureStatuses([signature])).value[0]
      if (status?.err) throw new Error(move.reasonOf(status.err))
      return status && status.confirmationStatus !== 'processed'
    })
  }

  async #until(done: () => Promise<unknown>) {
    for (const start = performance.now(); performance.now() - start < LIMIT_MS; await pause()) if (await done()) return
    throw new Error('no answer')
  }
}
