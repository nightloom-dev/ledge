// The activity list: news from the table, joined with the transactions this page has sent.

import type { Sent } from './moves.ts'
import { dropped, type News } from './compare.ts'
import type { Entry } from './types.ts'

const KEPT = 40

export class Log {
  entries: Entry[] = []
  #me: string
  #next = 0
  /** Transactions whose effect has not shown up on the table yet. */
  #early: Sent[] = []

  constructor(me: string) { this.#me = me }

  add(news: News[]) {
    for (const n of news) {
      const entry: Entry = { ...n, id: this.#next++, at: Date.now() }
      const i = n.who === this.#me ? this.#early.findIndex(s => s.kind === n.kind) : -1
      if (i >= 0) entry.signature = this.#early.splice(i, 1)[0]!.signature
      const last = this.entries[0]
      if (n.who && n.kind === 'drop' && last?.kind === 'drop' && last.who === n.who) {
        // Drops in a row share a line, otherwise they push everything else out of sight.
        const total = dropped(n.who, (last.coins ?? 1) + (n.coins ?? 1))
        this.entries = [{ ...last, ...total, at: entry.at, signature: entry.signature ?? last.signature }, ...this.entries.slice(1)]
      } else this.entries = [entry, ...this.entries].slice(0, KEPT)
    }
  }

  sign(sent: Sent) {
    const entry = this.entries.find(e => e.kind === sent.kind && e.who === this.#me
      && (e.kind === 'drop' || !e.signature) && Date.now() - e.at < 5000)
    if (!entry) { this.#early.push(sent); return }
    this.entries = this.entries.map(e => (e === entry ? { ...e, signature: sent.signature } : e))
  }
}
