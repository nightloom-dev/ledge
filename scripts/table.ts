// Sets up a table: node scripts/table.ts open | open-cash | delegate | show | checkpoint | home  [--id 1]
// `open` and `open-cash` also take --open 500 --step 11 --hopper 200. LEDGE_PAYER is the path of the payer's keypair file.
// `checkpoint` writes the table to Solana, `home` also takes it out of the rollup.

import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { ROLLUP } from '../web/src/chain/index.ts'
import * as chain from '../web/src/chain/moves.ts'
import { Sender } from '../web/src/chain/send.ts'
import { readTable, TABLE_BYTES } from '../web/src/game/table.ts'

const DEVNET = 'https://api.devnet.solana.com'

const { values: flag, positionals: [command] } = parseArgs({
  allowPositionals: true,
  options: {
    id: { type: 'string', default: '1' }, open: { type: 'string', default: '500' }, step: { type: 'string', default: '11' },
    hopper: { type: 'string', default: '200' }, rpc: { type: 'string', default: ROLLUP },
  },
})
const id = Number(flag.id)
const table = await chain.tableAddress(id)
const devnet = new chain.Connection(DEVNET, 'confirmed')

async function payer() {
  const path = process.env.LEDGE_PAYER
  if (!path) throw new Error('set LEDGE_PAYER to the path of the payer keypair file')
  try {
    return await chain.Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, 'utf8')) as number[]))
  } catch {
    // A parse error would quote the file.
    throw new Error('LEDGE_PAYER is not a readable keypair file')
  }
}

async function onDevnet(key: chain.Keypair, instruction: chain.TransactionInstruction) {
  const signature = await chain.sendAndConfirmTransaction(devnet, new chain.Transaction().add(instruction), [key])
  console.log('devnet', signature)
}

async function show() {
  for (const [where, connection] of [['devnet', devnet], ['rollup', new chain.Connection(flag.rpc, 'processed')]] as const) {
    const account = await connection.getAccountInfo(table)
    if (!account) { console.log(where, 'no account'); continue }
    const t = readTable(new Uint8Array(account.data.subarray(8, 8 + TABLE_BYTES)))
    const delegated = String(account.owner) === String(chain.DELEGATION)
    console.log(`${where}: ${delegated ? 'delegated, ' : ''}round ${t.round}, ${t.phase} (step ${t.step}), deadline ${t.deadline}, `
      + `${t.coins.length} coins on the shelf, hopper ${t.hopper / 100}, ${t.seats.length} seats, ${t.slots.filter(s => s.owner).length} slots owned, `
      + `${t.openSlots}/${t.stepSlots} slots open/step`)
  }
}

console.log('table', id, String(table))
if (command === 'open' || command === 'open-cash') {
  const key = await payer()
  const open = command === 'open' ? chain.openTable : chain.openCashTable
  await onDevnet(key, await open(key.publicKey, table, { id, openSlots: Number(flag.open), stepSlots: Number(flag.step), hopper: Number(flag.hopper) }))
} else if (command === 'delegate') {
  const key = await payer()
  await onDevnet(key, await chain.delegateTable(key.publicKey, table, id))
} else if (command === 'checkpoint' || command === 'home') {
  const key = await payer()
  const settle = command === 'home' ? chain.bringHome : chain.checkpoint
  const receipt = await new Sender().send(new chain.Connection(flag.rpc, 'processed'), key, [settle(key.publicKey, table)])
  console.log('rollup', receipt)
  if (!receipt.ok) process.exitCode = 1
} else if (command === 'show') {
  await show()
} else {
  console.error('usage: node scripts/table.ts open | open-cash | delegate | show | checkpoint | home')
  process.exitCode = 1
}
process.exit()
