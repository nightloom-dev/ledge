// Every push is played a second time in this browser. A ticket for each says whether it ended the same way on the chain.

import type { CSSProperties } from 'react'
import { Out, PROGRAM_LINK, txLink } from './marks.tsx'
import type { HudProps } from './types.ts'

const SHOWN = 6

export function Proof({ table, pushes, links }: Pick<HudProps, 'table' | 'pushes' | 'links'>) {
  const tickets = pushes.filter(p => p.check).slice(0, SHOWN)
  return (
    <section className="proof panel" aria-labelledby="proof">
      <h2 id="proof">Every push is checked</h2>
      <p className="note">This page plays each push again and compares every coin with the chain.</p>
      <div className="printer" style={{ '--tickets': tickets.length } as CSSProperties}>
        <ol key={tickets[0]?.round}>
          <li className="next"><b>Push {table.round + 1}</b><small>{{ open: 'is next', drawing: 'is being drawn', pushing: 'is on its way' }[table.phase]}</small></li>
          {tickets.map(({ round, check }) => {
            const { draw, push } = links.get(round) ?? {}
            return (
              <li key={round} data-ok={check!.ok ? '' : undefined}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.6" /><path d={check!.ok ? 'M7.2 12.6l3.3 3.2 6.4-7' : 'M8.4 8.4l7.2 7.2M15.6 8.4l-7.2 7.2'} /></svg>
                <span><b>Push {round}</b><small>{check!.ok ? <>{check!.coins}/{check!.coins}<span> coins</span> match</> : 'does not match'}</small></span>
                <span className="links">{draw && <Out to={txLink(draw)}>draw</Out>}{push && <Out to={txLink(push)}>push</Out>}</span>
              </li>
            )
          })}
        </ol>
      </div>
      <p className="note">18 physics steps in a <b>MagicBlock Ephemeral Rollup</b>, the draw from <b>MagicBlock VRF</b>. <Out to={PROGRAM_LINK}>Program</Out></p>
    </section>
  )
}
