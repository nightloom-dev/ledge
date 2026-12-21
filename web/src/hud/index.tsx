// Everything around the machine.

import { useEffect, useState, type CSSProperties } from 'react'
import { SLOTS } from '../game/index.ts'
import { Checks } from './checks.tsx'
import { Help } from './help.tsx'
import { Activity, Players } from './lists.tsx'
import { Purse } from './purse.tsx'
import { RoundBar } from './round.tsx'
import { SlotPanel } from './slot.tsx'
import type { HudProps } from './types.ts'
import './tokens.css'
import './layout.css'
import './panels.css'
import './lists.css'

export type { Checks, Entry, HudProps } from './types.ts'

/** How far the slot panel may reach over the shelf, from the middle of the outermost plate. */
const REACH = 130
const [PANEL, COLUMN] = [278, 300]
const TABS = ['activity', 'players', 'checks'] as const

/** Beside the machine near the plate, so that the coins over it stay in sight; over the side column where there is no room. */
function besides(slot: number, plate: HudProps['plate']): CSSProperties {
  const left = slot < SLOTS / 2
  const { x, y } = plate(slot)
  const fromSide = (at: number) => (left ? at : innerWidth - at)
  const machine = fromSide(plate(left ? 0 : SLOTS - 1).x)
  const furthest = Math.min(fromSide(x) - 8, machine + REACH) - PANEL
  const roomy = furthest >= COLUMN
  const inset = roomy ? Math.min(furthest, Math.max(COLUMN, machine - PANEL)) : 12
  return { bottom: roomy ? innerHeight - y + 44 : 122, [left ? 'left' : 'right']: inset }
}

export function Hud(props: HudProps) {
  const { table, feed, chosen, onChoose, onDrop, plate } = props
  const [tab, setTab] = useState<(typeof TABS)[number]>('activity')
  const [, resized] = useState(0)

  useEffect(() => {
    const again = () => resized(n => n + 1)
    addEventListener('resize', again)
    return () => removeEventListener('resize', again)
  }, [])

  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const inside = (selector: string) => e.target instanceof Element && e.target.closest(selector) !== null
      if (inside('dialog[open]') || (inside('input') && e.key !== 'Escape') || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'Escape') onChoose(null)
      else if (e.key >= '1' && e.key <= String(SLOTS)) onChoose(Number(e.key) - 1)
      else if (e.key === 'ArrowLeft') onChoose(((chosen ?? 0) + SLOTS - 1) % SLOTS)
      else if (e.key === 'ArrowRight') onChoose(((chosen ?? SLOTS - 1) + 1) % SLOTS)
      else if (e.repeat || inside('button, a, summary')) return
      else if (e.key === 'Enter') document.querySelector<HTMLButtonElement>('.slot .act')?.click()
      else if (e.key === ' ') { e.preventDefault(); onDrop() }
    }
    addEventListener('keydown', press)
    return () => removeEventListener('keydown', press)
  }, [chosen, onChoose, onDrop])

  return (
    <div className="hud" data-tab={tab} data-choosing={chosen === null ? undefined : ''}>
      <nav className="tabs" aria-label="More about the table">
        {TABS.map(name => <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}
      </nav>
      <div className="column">
        <header className="title">
          <h1>Ledge</h1>
          <p>A coin pusher that runs on Solana. Own a piece of the edge and keep the coins that fall past it.</p>
          <Help />
          <button className="link" onClick={props.onMute}>Sound {props.muted ? 'off' : 'on'}</button>
        </header>
        <Activity log={props.log} me={feed.me} />
      </div>
      <div className="column">
        <Purse table={table} feed={feed} />
        <div className="side">
          <Players table={table} me={feed.me} />
          <Checks checks={props.checks} table={table} />
        </div>
      </div>
      <RoundBar {...props} />
      {chosen !== null && (
        <div className="by-plate" style={besides(chosen, plate)}>
          <SlotPanel key={`${chosen} ${table.slots[chosen]?.owner}`} slot={chosen} {...props} />
        </div>
      )}
    </div>
  )
}
