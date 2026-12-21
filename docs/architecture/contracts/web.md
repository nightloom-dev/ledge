# Contracts between the web modules

Data types live in `web/src/game` (`Table`, `Push`, `Feed`, `Receipt`). Read them first.

## stage

`web/src/stage/index.ts` exports:

```ts
export interface StageEvents {
  /** The player points at the shelf (x in coin diameters, 0..10) or away from it. */
  aim(x: number | null): void
  /** The player clicked the shelf: drop a coin here. */
  drop(x: number): void
  /** The player clicked the plate of a slot, 0..7. */
  slot(slot: number): void
}
export interface Stage {
  /** Shows a table at rest. Coins that are new since the last call fall onto the shelf. */
  show(table: Table, me: string): void
  /** Plays a push. Resolves when the last coin has landed. `show` calls made meanwhile are kept until then, except slot plates. */
  play(push: Push, stepMs: number): Promise<void>
  /** Marks a plate as chosen, or none. */
  choose(slot: number | null): void
  /** Where the plate of a slot is on screen, in CSS pixels, for a panel next to it. */
  plate(slot: number): { x: number; y: number }
  dispose(): void
}
export function createStage(host: HTMLElement, events: StageEvents): Stage
```

## hud

`web/src/hud/index.tsx` exports `Hud`, a React component that draws everything except the machine:

```ts
export interface HudProps {
  feed: Feed
  table: Table            // the table to show now
  chosen: number | null   // slot whose panel is open
  onChoose(slot: number | null): void
  onDrop(x?: number): void
  plate(slot: number): { x: number; y: number }
  log: Entry[]            // newest first, made in web/src/main.tsx by comparing tables
  checks: Checks          // pushes replayed in this browser
  notice: string | null   // why the last move was turned down
}
export type Entry = { id: number; at: number; text: string; who?: string; signature?: string }
export interface Checks { done: number; matched: number; lastRound: number | null; moves: number; lastMs: number | null }
```

## chain

`web/src/chain/index.ts` exports `connect(engine: Engine): Promise<Feed>`: the live table on MagicBlock devnet.

## main.tsx

Loads the engine, picks the feed (`connect`, or `LocalFeed` with `?local` in the address), creates the stage, plays a push as soon as
a table in the `pushing` phase arrives (replay → `stage.play`), compares the replay with the table the chain ends up with, keeps the log.
