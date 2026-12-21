import { useRef, type CSSProperties } from 'react'
import { COIN, nameOf, type Table } from '../game/index.ts'
import { CoinMark, colours, Out, PROGRAM_LINK } from './marks.tsx'
import { coins, exact, plural } from './money.ts'
import type { HudProps } from './types.ts'

/** Coins of a drawing: value, left, top, and the size when it is not the usual one. */
type Lying = [value: number, x: number, y: number, size?: number]
const Coins = ({ lie }: { lie: Lying[] }) => lie.map(([value, x, y, size = 40], i) => (
  <span key={i} className="lying" data-value={value} style={{ left: x, top: y, fontSize: size }}><CoinMark value={value} /></span>
))
/** A key of the machine, as large as there. */
const Cap = ({ x, price, name, owner, me }: { x: number; price: string; name: string; owner: string | null; me: string }) => (
  <span className="cap" style={{ ...colours(owner, me), left: x } as CSSProperties}><b>{price}</b>{name}</span>
)

/** The money of the table as the program counts it. It refuses every move after which this does not add up. */
function Books({ table }: { table: Table }) {
  const falling = table.phase === 'pushing' ? table.won.reduce((sum, n) => sum + n, 0) : 0
  const shelf = (table.coins.reduce((sum, c) => sum + c.value, 0) + falling) * COIN
  const seats = table.seats.reduce((sum, s) => sum + s.cents, 0)
  const lines: [string, number][] = [['On the shelf', shelf], ['In the hopper', table.hopper], [`With ${plural(table.seats.length, 'player')}`, seats]]
  return (
    <dl className="books">
      {lines.map(([what, cents]) => <div key={what}><dt>{what}</dt><dd>{exact(cents)}</dd></div>)}
      <div><dt>Together</dt><dd>{exact(shelf + table.hopper + seats)}</dd></div>
      <div><dt>In play, says the program</dt><dd>{exact(table.issued)}</dd></div>
    </dl>
  )
}

export function Help({ table, feed: { me }, links }: Pick<HudProps, 'table' | 'feed' | 'links'>) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const open = () => { dialog.current?.showModal(); title.current?.focus() }
  const close = () => dialog.current?.close()
  const other = table.slots.find(s => s.owner && s.owner !== me)
  const steps = [...links.values()].reduce((sum, l) => sum + l.steps, 0)
  return (
    <>
      <button className="key" onClick={open}>How it works</button>
      <dialog ref={dialog} className="help panel" aria-labelledby="help" onClick={e => { if (e.target === e.currentTarget) close() }}>
        <div>
          <h2 id="help" ref={title} tabIndex={-1}>How it works</h2>
          <ol className="steps">
            <li>
              <div className="scene" aria-hidden="true">
                <Coins lie={[[1, 22, 72], [5, 66, 84], [1, 108, 76], [1, 196, 78], [1, 44, 114], [20, 88, 120], [1, 132, 114], [1, 178, 118], [1, 140, 24, 54]]} />
              </div>
              <p><b>Drop a coin.</b> It lands behind the pile, and the pusher shoves everything toward the edge.</p>
            </li>
            <li>
              <div className="scene edge" aria-hidden="true">
                <Coins lie={[[1, 14, 18], [1, 60, 8], [20, 104, 14], [1, 150, 6], [1, 196, 16], [1, 38, 48], [5, 106, 62, 46]]} />
                {other && <Cap x={18} price={coins(other.price)} name={nameOf(other.owner!)} owner={other.owner} me={me} />}<Cap x={96} price="12" name="yours" owner={me} me={me} /><Cap x={174} price="1" name="take it" owner={null} me={me} />
                <b className="gain">+5</b>
              </div>
              <p><b>Own a slot.</b> The edge has eight. Every coin that falls past yours goes to your purse.</p>
            </li>
            <li>
              <div className="scene price" aria-hidden="true">
                <Cap x={92} price="12" name="yours" owner={me} me={me} />
                <i className="rail well"><i /></i><span>easy to lose</span><span>high rent</span>
              </div>
              <p><b>Name your price.</b> Every slot is always for sale at the price its owner asks.</p>
            </li>
          </ol>
          <div className="more">
            <section>
              <h3>One round</h3>
              <p>About five seconds of trading. Then trading closes, a random draw sets how far the pusher goes and how it tilts, and it pushes. Nobody can know the push while slots can still be bought.</p>
              <h3>Where the money goes</h3>
              <p>The house keeps nothing. Rent is 4% of the asking price each round, a sale costs the seller 5%, and asking less than before costs 4% of the difference. All of it goes to the hopper above the shelf and falls back into the game. A slot whose owner cannot pay the rent is free again.</p>
              <h3>Who plays</h3>
              <p>Mabel, Otis and Pearl sit at every free table. They are not people but a part of the program, and each holds two slots at most. At the other table a coin is 0.001 SOL of devnet, Solana's test network: the program holds the money, and it can only go back to the wallet that paid it in.</p>
            </section>
            <section>
              <h3>What runs on Solana</h3>
              <p>All of it. A program moves every coin: 18 steps of physics for each push, in a MagicBlock Ephemeral Rollup. The draw comes from MagicBlock VRF after trading has closed. No server keeps the time, the open pages send each step{steps > 0 && <>, and this one has sent <b>{steps}</b></>}.</p>
              <h3>How to check it</h3>
              <p>This page plays each push again with the program's own code and compares every coin. Its tickets say how each one went and link to the transactions. The program also stops if the money does not add up:</p>
              <Books table={table} />
            </section>
          </div>
          <footer>
            <Out to={PROGRAM_LINK}>Program on Solana</Out>
            <Out to="https://github.com/nightloom-dev/ledge">Code on GitHub</Out>
            <button className="key" onClick={close}>Back to the table</button>
          </footer>
        </div>
      </dialog>
    </>
  )
}
