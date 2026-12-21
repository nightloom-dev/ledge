# Architecture

Ledge is a coin pusher that runs inside a Solana program. One rule shapes the code: **the game knows nothing about Solana, and nothing else knows the rules.**

```
crates/game/        The whole game: coins, pusher, slots, rent, payouts. No chain, no clock, no randomness of its own.
program/            Solana program: accounts, signatures, delegation, random draws. Calls crates/game.
web/src/game/       The same crate in the browser (WebAssembly), the byte layout of a table, player names.
web/src/chain/      Talks to Solana and the rollup: keys, instructions, live table feed, keeping the clock moving.
web/src/stage/      The 3D machine. Draws a table and a push, reports where the player points.
web/src/hud/        Everything around the machine: balance, slot panel, players, activity, checks, help.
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

## Limits checked by `scripts/check`

- No file over 300 lines. No `utils`, `helpers` or `common` folders.
- `crates/game` depends on `bytemuck` only.
- `stage`, `hud` and `chain` do not import each other.
