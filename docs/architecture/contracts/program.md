# Program interface

Program `BAe9HAkdxZoCN3eSdhGJK7TkVdbrup9UhGjwRHRvtFtE` (Solana devnet and MagicBlock devnet rollup).

Table account: PDA `["table", id: u64 LE]`. Data = 8 bytes of Anchor discriminator + the 3432 bytes of `crates/game/src/table.rs` + table id + host.
Table 1 is the practice table, table 2 the one for devnet SOL.

Purse account: PDA `["purse", table, player]`: table, player, wallet (32 bytes each), cents u32. Vault: PDA `["vault", table]`, holds the
SOL. One coin is 100 cents, one cent is 10,000 lamports.

Instruction data = first 8 bytes of `sha256("global:<name>")` + arguments, little endian, no padding.

| Name | Arguments | Accounts (s = signer, w = writable) | Runs on |
|---|---|---|---|
| `open_table` | id u64, open_slots u16, step_slots u16, hopper u32 | payer s w, table w, system program | Solana |
| `open_cash_table` | as `open_table` | as `open_table`, then vault w | Solana |
| `delegate_table` | id u64 | from the IDL (`#[delegate]`) | Solana |
| `deposit` | coins u32 | wallet s w, player s, table, purse w, vault w, system program | Solana |
| `delegate_purse` | – | from the IDL (`#[delegate]`) | Solana |
| `sit` | – | player s, table w, purse w | rollup |
| `stand` | – | player or wallet s w, table w, purse w, magic program, magic context w | rollup |
| `withdraw` | – | wallet w, table, purse w, vault w, system program | Solana, called by anyone |
| `join` | – | player s, table w | rollup |
| `drop_coin` | x u16 (1024 = one coin) | player s, table w | rollup |
| `buy` | slot u8, max u32, ask u32 | player s, table w | rollup |
| `reprice` | slot u8, ask u32 | player s, table w | rollup |
| `close` | – | payer s w, table w, oracle queue w, then what `#[vrf]` adds (see the IDL) | rollup |
| `land` | 32 random bytes, round u32 | VRF program identity s, table w | rollup, called by VRF |
| `tick` | – | table w | rollup |
| `checkpoint` | – | payer s w, table w, magic program, magic context w; the host of the table only | rollup |
| `bring_home` | – | as `checkpoint` | rollup |

Both `delegate_*` go to one validator, `ROLLUP` in `program/src/contexts.rs`. A player is any ed25519 key; an empty one is fine, transactions on the rollup are free. `close` and `tick` that come too early
succeed and change nothing. Refusals are Anchor errors 6000 + position in `Refused` (`crates/game/src/rules.rs`).
`tick` moves the steps that are due, at most two, and needs a compute budget of 1 400 000.
