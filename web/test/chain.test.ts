import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { nextMove, SlotClock, type Sent } from '../src/chain/clock.ts'
import { endpointFrom, ROLLUP, tableFrom } from '../src/chain/index.ts'
import * as move from '../src/chain/moves.ts'
import { REASONS } from '../src/game/engine.ts'

const player = (await move.Keypair.fromSeed(new Uint8Array(32).fill(9))).publicKey
const wallet = (await move.Keypair.fromSeed(new Uint8Array(32).fill(8))).publicKey
const table = await move.tableAddress(1)
const identity = await move.identityAddress()

/** Accounts as `[address, s, w]`. */
const keys = (ix: move.TransactionInstruction) => ix.keys.map(k => [String(k.pubkey), k.isSigner, k.isWritable])

const all = {
  open_table: move.openTable(player, table, { id: 1, openSlots: 500, stepSlots: 11, hopper: 200 }),
  delegate_table: await move.delegateTable(player, table, 1),
  join: move.join(player, table),
  drop_coin: move.dropCoin(player, table, 3),
  buy: move.buy(player, table, 5, 100, 730),
  reprice: move.reprice(player, table, 5, 730),
  close: move.close(player, table, identity),
  tick: move.tick(table),
  checkpoint: move.checkpoint(player, table),
  bring_home: move.bringHome(player, table),
  deposit: await move.deposit(wallet, player, table, 50),
  delegate_purse: await move.delegatePurse(wallet, player, table),
  sit: await move.sit(player, table),
  stand: await move.stand(player, table),
  withdraw: await move.withdraw(wallet, player, table),
}

test('discriminators are the hashes of the instruction names', () => {
  for (const [name, bytes] of Object.entries(move.DISCRIMINATORS)) {
    assert.deepEqual(bytes, [...createHash('sha256').update(`global:${name}`).digest().subarray(0, 8)], name)
  }
})

test('arguments are little endian, without padding', () => {
  const args = (ix: move.TransactionInstruction) => [...ix.data.subarray(8)]
  assert.deepEqual(args(all.drop_coin), [0, 12])
  assert.deepEqual(args(all.buy), [5, 100, 0, 0, 0, 218, 2, 0, 0])
  assert.deepEqual(args(all.reprice), [5, 218, 2, 0, 0])
  assert.deepEqual(args(all.open_table), [1, 0, 0, 0, 0, 0, 0, 0, 244, 1, 11, 0, 200, 0, 0, 0])
  assert.deepEqual(args(all.delegate_table), [1, 0, 0, 0, 0, 0, 0, 0])
  assert.equal(all.tick.data.length, 8)
  assert.deepEqual(args(move.dropCoin(player, table, -1)), [0, 0])
})

test('accounts come in the order the program takes them', () => {
  const [p, t] = [String(player), String(table)]
  assert.deepEqual(keys(all.drop_coin), [[p, true, false], [t, false, true]])
  assert.deepEqual(keys(all.tick), [[t, false, true]])
  assert.deepEqual(keys(all.close), [
    [p, true, true], [t, false, true], [String(move.ORACLE_QUEUE), false, true], [String(identity), false, false],
    [String(move.VRF), false, false], ['SysvarS1otHashes111111111111111111111111111', false, false], ['11111111111111111111111111111111', false, false],
  ])
  assert.equal(all.delegate_table.keys.length, 8)
  assert.equal(String(all.delegate_table.keys[4]!.pubkey), t)
})

const idl = new URL('../src/chain/ledge.json', import.meta.url)
test('instructions agree with the IDL of the program', { skip: !existsSync(idl) && 'no IDL yet' }, () => {
  interface Account { name: string; signer?: boolean; writable?: boolean; address?: string }
  const { instructions } = JSON.parse(readFileSync(idl, 'utf8')) as { instructions: { name: string; discriminator: number[]; accounts: Account[] }[] }
  for (const [name, ix] of Object.entries(all)) {
    const wanted = instructions.find(i => i.name === name)
    assert.ok(wanted, name)
    assert.deepEqual([...ix.data.subarray(0, 8)], wanted.discriminator, name)
    assert.equal(ix.keys.length, wanted.accounts.length, name)
    wanted.accounts.forEach((account, i) => {
      const at = `${name}.${account.name}`
      assert.equal(ix.keys[i]!.isSigner, !!account.signer, at)
      assert.equal(ix.keys[i]!.isWritable, !!account.writable, at)
      if (account.address) assert.equal(String(ix.keys[i]!.pubkey), account.address, at)
    })
  }
})

test('custom errors become reasons', () => {
  assert.equal(move.reasonOf({ InstructionError: [1, { Custom: 6000 }] }), 'closed')
  assert.equal(move.reasonOf({ InstructionError: [2n, { Custom: 6004n }] }), 'too-poor')
  assert.equal(move.reasonOf({ InstructionError: [0, { Custom: 6000 + REASONS.length - 1 }] }), 'broken')
  assert.equal(move.reasonOf({ InstructionError: [0, { Custom: 3012 }] }), 'broken')
  assert.equal(move.reasonOf({ InstructionError: [0, 'ProgramFailedToComplete'] }), 'broken')
  assert.equal(move.reasonOf('BlockhashNotFound'), 'broken')
})

test('the slot clock measures the slot length and ignores late news', () => {
  const clock = new SlotClock()
  assert.equal(clock.known, false)
  for (let i = 0; i <= 300; i++) clock.saw(1000 + i, i * 20)
  assert.equal(clock.ms, 20)
  assert.equal(clock.now(6000), 1300)
  assert.equal(clock.now(6100), 1305)
  // A slot that was five slots on its way must not pull the clock back by five.
  clock.saw(1296, 6020)
  assert.ok(clock.now(6100) >= 1304)
  // After a sleep the old marks are worth nothing.
  clock.saw(90_000, 7000)
  assert.equal(clock.now(7000), 90_000)
})

test('every page keeps the table moving, but does not repeat itself', () => {
  const open = { phase: 'open', deadline: 500 } as const
  const pushing = { phase: 'pushing', deadline: 500 } as const
  const drawing = { phase: 'drawing', deadline: 500 } as const
  assert.equal(nextMove(open, -10, null, 0, 0, false), null)
  assert.equal(nextMove(open, 5, null, 0, 20, false), null)
  assert.equal(nextMove(open, 25, null, 0, 20, false), 'close')
  assert.equal(nextMove(drawing, 25, null, 0, 20, false), 'close')
  assert.equal(nextMove(pushing, 25, null, 0, 20, false), 'tick')
  assert.equal(nextMove(pushing, 25, null, 0, 20, true), null)
  const sent: Sent = { deadline: 500, at: 1000, done: null }
  assert.equal(nextMove(pushing, 25, sent, 1599, 0, false), null)
  assert.equal(nextMove(pushing, 25, sent, 1600, 0, false), 'tick')
  // Answered: wait a moment for the new table, then try again, the move came too early.
  const done: Sent = { ...sent, done: 1100 }
  assert.equal(nextMove(pushing, 25, done, 1150, 0, false), null)
  assert.equal(nextMove(pushing, 25, done, 1200, 0, false), 'tick')
  // The table has moved since: the next step is free to go.
  assert.equal(nextMove({ phase: 'pushing', deadline: 511 }, 25, sent, 1001, 0, false), 'tick')
})

test('only this computer or MagicBlock may stand in for the rollup', () => {
  assert.equal(endpointFrom(null), ROLLUP)
  assert.equal(endpointFrom('https://devnet-as.magicblock.app'), 'https://devnet-as.magicblock.app')
  assert.equal(endpointFrom('http://127.0.0.1:7799'), 'http://127.0.0.1:7799')
  for (const bad of ['https://evil.example', 'https://magicblock.app.evil.example', 'http://devnet-eu.magicblock.app', 'https://evilmagicblock.app', 'javascript:alert(1)']) {
    assert.equal(endpointFrom(bad), ROLLUP, bad)
  }
  assert.equal(tableFrom(null), 1)
  assert.equal(tableFrom('7'), 7)
  assert.equal(tableFrom('-1'), 1)
})
