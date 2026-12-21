# Contracts between the web modules

The types are the contract; this page says where they are and what holds them together.

| Module | Types | Entry |
|---|---|---|
| `game` | `Table`, `Push` (`table.ts`, `engine.ts`), `Feed`, `Cash`, `Receipt` (`feed.ts`) | `Engine.load(wasm)`, `readTable(bytes)`, `LocalFeed` |
| `chain` | implements `Feed`, and `Cash` at a cash table | `connect(engine): Promise<Feed>` |
| `stage` | `Stage`, `StageEvents` (`stage/index.ts`) | `createStage(host, events): Stage` |
| `hud` | `HudProps`, `Entry`, `Checks` (`hud/types.ts`) | `Hud`, a React component that draws everything except the machine |

- `feed.latest` is the newest table with its raw bytes. The page may show an older one: a push holds the table back until its last coin has landed.
- `stage.play(push, stepMs)` resolves when the last coin has landed. `stage.show` calls made meanwhile wait, except slot plates.
- Moves return a `Receipt` and never throw: a refusal carries its reason.

## main.tsx

Loads the engine, picks the feed (`connect`, or `LocalFeed` with `?local` in the address), creates the stage, plays a push as soon as
a table in the `pushing` phase arrives (replay → `stage.play`), compares the replay with the table the chain ends up with, keeps the log.
`?table=2` picks another table, `?rpc=` another rollup endpoint.
