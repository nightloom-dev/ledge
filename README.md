# Ledge

**A coin pusher whose physics runs inside a Solana program.** Own a piece of the edge, and every coin that falls past it is yours.

**[Play it](https://nightloom-dev.github.io/ledge/)**: no wallet, no sign-up, free coins. The [second table](https://nightloom-dev.github.io/ledge/?table=2) plays for devnet SOL.

![The Ledge table: a coin pusher with eight priced slots along its edge](docs/media/table.jpg)

## The game

- **Drop a coin.** It lands behind the pile, and the pusher shoves everything toward the edge.
- **Own a slot.** The edge has eight. A coin that falls past your slot goes to your purse.
- **Name your price.** A slot is always for sale at the price its owner asks. Ask more and it is harder to take from you, but the rent is higher.

So the edge is a small market. Coins creep toward some slots and away from others, everybody sees the same shelf, and the question is what the next push is worth. A round takes about eight seconds: five to trade, a random draw, two for the push.

The house keeps nothing. Rent (4% of the asking price a round) and the sale fee (5%) go to the hopper and fall back onto the shelf.

## What runs on chain

Everything that decides the game: 70 to 100 coins, their collisions, the pusher, slots, rent, payouts. There is no game server, and the site is static files.

| | |
|---|---|
| **Ephemeral Rollup** | The whole table is one 3.5 KB account delegated to a MagicBlock rollup. A push is 18 physics steps, 110 ms apart, sent as separate transactions; each step resolves every collision on the shelf. |
| **VRF** | When trading closes, the program asks MagicBlock VRF for 32 random bytes. They set how far the pusher goes, how it tilts and what the hopper drops. Nobody can know the push while slots can still be bought. |
| **Free moves** | A visitor plays with a key made in the browser that has never held any SOL. No pop-ups, no faucet. |
| **Open clock** | Anyone may close trading or move the pusher; the pages that are open do it. A call that comes too early changes nothing. |
| **Checked books** | Each round ends with shelf + hopper + seats = money in play, or the transaction fails. |
| **House players** | Mabel, Otis and Pearl at the free table are part of the program. Their moves follow from the table and the last draw, they hold at most two slots each, and what they win beyond 60 coins goes back into the hopper. |

Measured on devnet on 22 December over 300 rounds in a row (`node scripts/play.ts --rounds 300`): all 300 pushes, replayed outside the chain, matched it coin for coin. Moves were confirmed in 77 ms (median) and at most 170 ms, the draw arrived 6 rollup slots (about 60 ms, median) after trading closed, and the heaviest call used 436,541 compute units.

## Check it yourself

**In the page.** The browser runs the same Rust code, compiled to WebAssembly. It takes the table and the random draw, computes the push itself, and compares every coin with what the program wrote. The count is on the right, under "Checked in your browser". Moves in the activity list link to their transactions.

**From a terminal.** This joins the live table with a new key, plays, and checks every push:

```sh
(cd web && npm ci) && scripts/wasm && node scripts/play.ts --rounds 5
```

**In the explorer.**

| | |
|---|---|
| Program | [`BAe9HAkdxZoCN3eSdhGJK7TkVdbrup9UhGjwRHRvtFtE`](https://explorer.solana.com/address/BAe9HAkdxZoCN3eSdhGJK7TkVdbrup9UhGjwRHRvtFtE?cluster=devnet) |
| Free table, live on the rollup | [`BwyhSkUM2zUZ31ctkh8GvHZKK1Y7yXwM6i9GhwRUB3ci`](https://explorer.solana.com/address/BwyhSkUM2zUZ31ctkh8GvHZKK1Y7yXwM6i9GhwRUB3ci?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) |
| Table for devnet SOL, live on the rollup | [`GHBd2NjnvorUd1WNAmWve9ezVd8GrxvHKXrGfPDUcRxw`](https://explorer.solana.com/address/GHBd2NjnvorUd1WNAmWve9ezVd8GrxvHKXrGfPDUcRxw?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) |

## Playing for devnet SOL

One coin is 0.001 SOL. Your wallet signs twice: to sit down and to leave.

1. **Sit down.** The SOL goes to a vault that only the program can spend, and the same amount in coins goes into a purse, which moves to the rollup.
2. **Play** with the key in the page. It can drop, buy and price, and cashing out always pays your wallet.
3. **Leave.** The coins go back into the purse, the purse back to Solana, and the program pays the SOL to the wallet it came from. It can go nowhere else.

Whoever opens a table pays for every coin that lies on it, so the vault covers all the coins in play from the start. There are no house players at this table.

## Limits

- Devnet only. Not audited.
- The rollup validator is fixed in the program, because whoever runs a rollup decides what it writes back. Players trust MagicBlock's validator while a table is there.
- The table moves only while somebody has the page open. With nobody there it waits, and the next visitor sets it going.
- Seats at the free table are for whoever comes: after 40 rounds without a move, a player's coins return to the game.
- Whoever steals the key in the page can lose your coins at the table, for example by buying their own slot at a high price. A lost page key needs a call to `stand` signed by the wallet, which the page does not offer yet.
- The table is written to Solana only when somebody asks for it. If the rollup lost its state, Solana's copy would be older than the vault.
- The program can still be upgraded, and the host of a table can pause it by bringing it home.

## Code

```
crates/game/   The whole game in 600 lines of Rust: shelf, rules, house players. Knows nothing about Solana.
program/       The Solana program: accounts, signatures, delegation, random draws, the vault.
web/           The page: React panels, a three.js machine, the same Rust as WebAssembly.
scripts/       Open a table, play from a terminal, check everything.
```

[Architecture](docs/architecture/ARCHITECTURE.md) · [Program interface](docs/architecture/contracts/program.md)

```sh
(cd web && npm ci)
scripts/check             # game, web, module boundaries: needs Rust with wasm32-unknown-unknown, and Node 24
scripts/check program     # also builds the program and plays rounds in a simulated rollup: needs the Solana tools
(cd web && npm run dev)   # the page, on the live table; add ?local to play without a network
```

MIT
