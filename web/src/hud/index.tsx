// Everything around the machine.

import { useEffect } from 'react'
import { SLOTS } from '../game/index.ts'
import { Help } from './help.tsx'
import { Activity, Falls, Players } from './lists.tsx'
import { Proof } from './proof.tsx'
import { Amount, Purse } from './purse.tsx'
import { Console } from './console.tsx'
import type { HudProps } from './types.ts'
import './tokens.css'
import './layout.css'
import './parts.css'
import './console.css'
import './columns.css'
import './help.css'
import './sizes.css'

/** The slots by number and arrow, the main button by space, the slot panel by enter and escape. Arrows on the price slider move the slider. */
function useKeys({ chosen, onChoose, onDrop }: Pick<HudProps, 'chosen' | 'onChoose' | 'onDrop'>) {
  useEffect(() => {
    // The slot panel takes the focus itself; its ring shows only to those who use keys.
    const point = () => { delete document.documentElement.dataset.keys }
    const press = (e: KeyboardEvent) => {
      document.documentElement.dataset.keys = ''
      const inside = (selector: string) => e.target instanceof Element && e.target.closest(selector) !== null
      if (inside('dialog[open]') || (inside('[type=number]') && e.key !== 'Escape') || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'Escape') onChoose(null)
      else if (e.key >= '1' && e.key <= String(SLOTS)) onChoose(Number(e.key) - 1)
      else if (e.key.startsWith('Arrow') && inside('[type=range]')) return
      else if (e.key === 'ArrowLeft') onChoose(((chosen ?? 0) + SLOTS - 1) % SLOTS)
      else if (e.key === 'ArrowRight') onChoose(((chosen ?? SLOTS - 1) + 1) % SLOTS)
      else if (e.repeat || inside('button, a, summary')) return
      else if (e.key === 'Enter') { e.preventDefault(); document.querySelector<HTMLButtonElement>('.slot .main')?.click() }
      else if (e.key === ' ') { e.preventDefault(); onDrop() }
    }
    addEventListener('keydown', press)
    addEventListener('pointerdown', point)
    return () => { removeEventListener('keydown', press); removeEventListener('pointerdown', point) }
  }, [chosen, onChoose, onDrop])
}

export function Hud(props: HudProps) {
  const { table, feed, pushes, muted } = props
  useKeys(props)
  return (
    <div className="hud">
      <div className="pocket" aria-hidden="true"><Amount {...props} /></div>
      <div className="column">
        <header className="title">
          <h1>A coin pusher that runs on Solana</h1>
          <p>Eight slots at the edge, always for sale. Buy one and every coin that falls past it is yours.</p>
          <div>
            <Help {...props} />
            <button className="key" aria-pressed={!muted} onClick={props.onMute}>
              <svg className="sound" viewBox="0 0 20 16" aria-hidden="true"><path d="M1.5 5.5v5h3l4 3.5V2l-4 3.5z" />{muted ? <path d="M12.5 5.5l5 5M17.5 5.5l-5 5" /> : <path d="M12 5a4 4 0 0 1 0 6M14.6 2.6a7.6 7.6 0 0 1 0 10.8" />}</svg>
              Sound
            </button>
          </div>
        </header>
        <Falls table={table} pushes={pushes} me={feed.me} />
        <Activity log={props.log} me={feed.me} />
      </div>
      <div className="column">
        <Purse {...props} />
        <Players table={table} me={feed.me} />
        <Proof {...props} />
      </div>
      <Console {...props} />
    </div>
  )
}
