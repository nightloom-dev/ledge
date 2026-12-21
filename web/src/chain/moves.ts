// What the page says to the program: instruction bytes and accounts, and what its refusals mean.
// Encoded by hand, following program/src and docs/architecture/contracts/program.md.

import { PublicKey, TransactionInstruction } from '@solana/web3.js'
import { REASONS, type Reason } from '../game/engine.ts'

export { ComputeBudgetProgram, Connection, Keypair, PublicKey, sendAndConfirmTransaction, Transaction, TransactionInstruction } from '@solana/web3.js'

export const PROGRAM = new PublicKey('BAe9HAkdxZoCN3eSdhGJK7TkVdbrup9UhGjwRHRvtFtE')
export const DELEGATION = new PublicKey('DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh')
export const ORACLE_QUEUE = new PublicKey('5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc')
export const VRF = new PublicKey('Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz')
const SLOT_HASHES = new PublicKey('SysvarS1otHashes111111111111111111111111111')
const SYSTEM = new PublicKey('11111111111111111111111111111111')
const MAGIC = new PublicKey('Magic11111111111111111111111111111111111111')
const MAGIC_CONTEXT = new PublicKey('MagicContext1111111111111111111111111111111')

/** First 8 bytes of sha256("global:<name>"). */
export const DISCRIMINATORS = {
  open_table: [251, 98, 127, 54, 103, 12, 106, 246],
  delegate_table: [161, 66, 67, 113, 58, 219, 238, 170],
  join: [206, 55, 2, 106, 113, 220, 17, 163],
  drop_coin: [217, 244, 198, 139, 171, 139, 158, 84],
  buy: [102, 6, 61, 18, 1, 218, 235, 234],
  reprice: [148, 156, 223, 202, 159, 184, 56, 232],
  close: [98, 165, 201, 177, 108, 65, 206, 96],
  tick: [92, 79, 44, 8, 101, 80, 63, 15],
  checkpoint: [213, 200, 19, 204, 240, 143, 184, 252],
  bring_home: [16, 160, 103, 217, 204, 71, 238, 26],
  open_cash_table: [40, 20, 245, 162, 154, 126, 226, 197],
  deposit: [242, 35, 198, 137, 82, 225, 242, 182],
  delegate_purse: [83, 243, 254, 116, 64, 189, 253, 244],
  sit: [45, 56, 130, 121, 149, 249, 90, 216],
  stand: [215, 119, 10, 61, 97, 252, 126, 243],
  withdraw: [183, 18, 70, 156, 148, 109, 161, 34],
}

/** Discriminator, then each argument as `[value, bytes]`, little endian. */
export function encode(name: keyof typeof DISCRIMINATORS, ...args: [value: number, bytes: number][]): Uint8Array {
  const out = [...DISCRIMINATORS[name]]
  for (const [value, bytes] of args) for (let i = 0, rest = BigInt(value); i < bytes; i++, rest >>= 8n) out.push(Number(rest & 255n))
  return Uint8Array.from(out)
}

const pda = async (seeds: Uint8Array[], program = PROGRAM) => (await PublicKey.findProgramAddress(seeds, program))[0]
const text = (s: string) => new TextEncoder().encode(s)

export const tableAddress = (id: number) => pda([text('table'), encode('join', [id, 8]).subarray(8)])
/** The PDA that signs the program's requests for a random draw. */
export const identityAddress = () => pda([text('identity')])

const read = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: false })
const write = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: true })
const signer = (pubkey: PublicKey) => ({ pubkey, isSigner: true, isWritable: false })
const payer = (pubkey: PublicKey) => ({ pubkey, isSigner: true, isWritable: true })
const call = (data: Uint8Array, keys: ReturnType<typeof read>[]) => new TransactionInstruction({ programId: PROGRAM, keys, data })
const u = (value: number, max: number) => Math.min(max, Math.max(0, Math.round(value)))

const play = (data: Uint8Array, player: PublicKey, table: PublicKey) => call(data, [signer(player), write(table)])

export const join = (player: PublicKey, table: PublicKey) => play(encode('join'), player, table)
/** `x` in coin diameters from the left wall. */
export const dropCoin = (player: PublicKey, table: PublicKey, x: number) => play(encode('drop_coin', [u(x * 1024, 0xffff), 2]), player, table)
export const buy = (player: PublicKey, table: PublicKey, slot: number, max: number, ask: number) =>
  play(encode('buy', [slot, 1], [u(max, 0xffffffff), 4], [u(ask, 0xffffffff), 4]), player, table)
export const reprice = (player: PublicKey, table: PublicKey, slot: number, ask: number) =>
  play(encode('reprice', [slot, 1], [u(ask, 0xffffffff), 4]), player, table)

export const tick = (table: PublicKey) => call(encode('tick'), [write(table)])
export const close = (who: PublicKey, table: PublicKey, identity: PublicKey) =>
  call(encode('close'), [payer(who), write(table), write(ORACLE_QUEUE), read(identity), read(VRF), read(SLOT_HASHES), read(SYSTEM)])
const settle = (name: 'checkpoint' | 'bring_home') => (host: PublicKey, table: PublicKey) => call(encode(name), [payer(host), write(table), read(MAGIC), write(MAGIC_CONTEXT)])
/** Writes the table to Solana, where it stays in the rollup. Only who opened the table may ask. */
export const checkpoint = settle('checkpoint')
/** Writes the table to Solana and takes it out of the rollup. Only who opened the table may ask. */
export const bringHome = settle('bring_home')

type Setup = { id: number; openSlots: number; stepSlots: number; hopper: number }
const setup = (t: Setup): [number, number][] => [[t.id, 8], [t.openSlots, 2], [t.stepSlots, 2], [t.hopper, 4]]
export const openTable = (who: PublicKey, table: PublicKey, t: Setup) =>
  call(encode('open_table', ...setup(t)), [payer(who), write(table), read(SYSTEM)])
/** The one who opens a cash table pays for every coin on it. */
export const openCashTable = async (who: PublicKey, table: PublicKey, t: Setup) =>
  call(encode('open_cash_table', ...setup(t)), [payer(who), write(table), read(SYSTEM), write(await vaultAddress(table))])

/** What the delegation program wants to see beside the account itself. */
const delegation = async (account: PublicKey) => [
  write(await pda([text('buffer'), account.toBytes()])),
  write(await pda([text('delegation'), account.toBytes()], DELEGATION)),
  write(await pda([text('delegation-metadata'), account.toBytes()], DELEGATION)),
  write(account), read(PROGRAM), read(DELEGATION), read(SYSTEM),
]
export const delegateTable = async (who: PublicKey, table: PublicKey, id: number) =>
  call(encode('delegate_table', [id, 8]), [payer(who), ...await delegation(table)])

const vaultAddress = (table: PublicKey) => pda([text('vault'), table.toBytes()])
export const purseAddress = (table: PublicKey, player: PublicKey) => pda([text('purse'), table.toBytes(), player.toBytes()])
/** A purse is a discriminator, the table, the player, the wallet that paid in and the cents. */
export const walletOfPurse = (data: Uint8Array) => new PublicKey(data.slice(72, 104))

export const deposit = async (wallet: PublicKey, player: PublicKey, table: PublicKey, coins: number) =>
  call(encode('deposit', [coins, 4]), [payer(wallet), signer(player), read(table), write(await purseAddress(table, player)), write(await vaultAddress(table)), read(SYSTEM)])
export const delegatePurse = async (wallet: PublicKey, player: PublicKey, table: PublicKey) =>
  call(encode('delegate_purse'), [payer(wallet), signer(player), read(table), ...await delegation(await purseAddress(table, player))])
export const sit = async (player: PublicKey, table: PublicKey) =>
  call(encode('sit'), [signer(player), write(table), write(await purseAddress(table, player))])
export const stand = async (player: PublicKey, table: PublicKey) =>
  call(encode('stand'), [payer(player), write(table), write(await purseAddress(table, player)), read(MAGIC), write(MAGIC_CONTEXT)])
export const withdraw = async (wallet: PublicKey, player: PublicKey, table: PublicKey) =>
  call(encode('withdraw'), [write(wallet), read(table), write(await purseAddress(table, player)), write(await vaultAddress(table)), read(SYSTEM)])

/** Why a transaction failed: the program's `Custom: 6000 + n` is `REASONS[n]`. */
export function reasonOf(err: unknown): Reason {
  const [, detail] = (err as { InstructionError?: [unknown, unknown] } | null)?.InstructionError ?? []
  const code = (detail as { Custom?: number | bigint } | undefined)?.Custom
  return (code === undefined ? undefined : REASONS[Number(code) - 6000]) ?? 'broken'
}
