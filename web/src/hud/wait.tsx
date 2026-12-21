import { CoinMark } from './marks.tsx'

/** Before the first table has arrived. */
export const SettingUp = () => (
  <div className="wait" role="status">
    <div className="track well rolling"><i><CoinMark /></i></div>
    <p>Setting up the table</p>
  </div>
)

export const NoAnswer = () => (
  <div className="wait" role="alert">
    <section className="panel">
      <h2>The table on Solana does not answer right now</h2>
      <p className="note">You can play the same game inside this page: the same rules, no chain.</p>
      <p className="choices"><a className="key" href="?local">Play inside this page</a> <a className="key" href="">Try again</a></p>
    </section>
  </div>
)
