import { COIN, type Table } from '../game/index.ts'
import { txLink } from './marks.tsx'
import { exact, plural } from './money.ts'
import type { Checks as Numbers } from './types.ts'

export function Checks({ checks, table }: { checks: Numbers; table: Table }) {
  const { done, matched, moves, lastMs, steps, step } = checks
  const falling = table.phase === 'pushing' ? table.won.reduce((sum, n) => sum + n, 0) : 0
  const shelf = (table.coins.reduce((sum, c) => sum + c.value, 0) + falling) * COIN
  const seats = table.seats.reduce((sum, s) => sum + s.cents, 0)
  return (
    <section className="checks" aria-labelledby="checks">
      <h2 id="checks">Checked in your browser</h2>
      <p className="verdict">
        {done === 0 ? 'Waiting for the first full push' : <><b>{matched} of {done}</b> {done === 1 ? 'push matches' : 'pushes match'} the program</>}
      </p>
      <dl>
        <div><dt>Moves you sent</dt><dd>{moves}</dd></div>
        <div><dt>Last one confirmed in</dt><dd>{lastMs === null ? '–' : `${Math.round(lastMs)} ms`}</dd></div>
        <div><dt>Pusher moves sent from here</dt><dd>{step ? <a href={txLink(step)} target="_blank" rel="noreferrer">{steps} tx</a> : steps}</dd></div>
      </dl>
      <details>
        <summary>What is checked</summary>
        <p>
          Every coin is moved by a Solana program, not by a game server. This page runs the same code on the same
          numbers and compares where each coin ends up. The push itself comes from a verifiable random draw (VRF)
          made after trading closes. No server keeps the time either: the open pages send each step of the pusher.
        </p>
        <p>The program stops if the money does not add up:</p>
        <dl className="books">
          <div><dt>On the shelf</dt><dd>{exact(shelf)}</dd></div>
          <div><dt>In the hopper</dt><dd>{exact(table.hopper)}</dd></div>
          <div><dt>With {plural(table.seats.length, 'player')}</dt><dd>{exact(seats)}</dd></div>
          <div><dt>Sum</dt><dd>{exact(shelf + table.hopper + seats)}</dd></div>
          <div><dt>Money in play</dt><dd>{exact(table.issued)}</dd></div>
        </dl>
      </details>
    </section>
  )
}
