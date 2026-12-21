# Architecture

Ledge is a coin pusher that runs inside a Solana program. One rule shapes the code: **the game knows nothing about Solana, and nothing else knows the rules.**

```
crates/game/        The whole game: coins, pusher, slots, rent, payouts. No chain, no clock, no randomness of its own.
program/            Solana program: accounts, signatures, delegation, random draws. Calls crates/game.
web/src/game/       The same crate in the browser (WebAssembly), the byte layout of a table, player names and colours.
web/src/chain/      Talks to Solana and the rollup: keys, instructions, live table feed, keeping the clock moving.
web/src/stage/      The 3D machine. Draws a table and a push, reports where the player points.
web/src/hud/        Everything around the machine: purse, console, slot panel, players, activity, checks, help.
web/src/main.tsx    Wires the four together. The only file that knows them all.
scripts/            Build, deploy and set up a table on devnet; play a round from the terminal.
```

Imports point one way: `hud`, `stage` and `chain` import `game`; they never import each other. `game` imports nothing.

## One round

```
Open ──deadline──► close ──► VRF ──► land ──► tick × 18 ──► settle ──► Open
players drop coins,          random   pusher moves,          coins paid to slot owners,
buy and price slots          draw     coins fall             rent taken, books checked
```

1. **Open.** Players send `drop`, `buy`, `reprice` to the rollup. Every one is a transaction.
2. **Close.** After the deadline nobody can act. Any client sends `close`, which asks MagicBlock VRF for 32 random bytes.
3. **Land.** The VRF callback sets how far the pusher goes, how it tilts, and where the hopper coins land. Nobody can know the push while slots can still be bought.
4. **Tick.** Any client sends `tick`; the program moves the pusher one step and resolves every coin collision.
5. **Settle.** The last tick pays the coins to slot owners, takes rent, and refuses to go on unless shelf + hopper + seats equals the money in play.

There is no game server. Whoever has the page open keeps the clock moving; a tick that comes too early changes nothing.

At a practice table three regulars (`crates/game/src/regulars.rs`) move at the start of each round. Their moves follow from the table and
the last draw, so a replay in the browser contains them too. After 40 silent rounds a practice player loses the seat to the hopper.

## Money at a cash table

```
Solana   deposit (SOL to the vault, coins to a purse) ──► delegate_purse                        withdraw (SOL to the same wallet)
rollup                                                        └──► sit ──► play ──► stand ──────────┘
```

The purse is an account of its own, so a player comes and goes while the table stays in the rollup. `open_cash_table` makes the opener
pay for every coin on the table: the vault holds `issued` plus all purses at any time.

## Limits checked by `scripts/check`

- No file over 300 lines. No `utils`, `helpers` or `common` folders.
- `crates/game` depends on `bytemuck` only.
- `stage`, `hud` and `chain` do not import each other.
