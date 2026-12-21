import { useRef } from 'react'

const PROGRAM = 'https://explorer.solana.com/address/BAe9HAkdxZoCN3eSdhGJK7TkVdbrup9UhGjwRHRvtFtE?cluster=devnet'

export function Help() {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button className="how link" onClick={() => dialog.current?.showModal()}>How it works</button>
      <dialog ref={dialog} className="help sign" aria-labelledby="help" onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
        <div>
          <h2 id="help">How it works</h2>
          <ol>
            <li><b>Drop a coin.</b> It lands behind the pile. The pusher shoves everything toward the edge.</li>
            <li><b>Own a slot.</b> The edge has eight. A coin that falls past your slot goes to your purse.</li>
            <li><b>Name your price.</b> Every slot is always for sale at the price its owner asks. Ask more and it is harder to take from you, but the rent is higher.</li>
          </ol>
          <h3>One round</h3>
          <p>About five seconds of trading. Then trading closes, a random draw sets how far the pusher goes and how it tilts, and it pushes. Nobody can know the push while slots can still be bought.</p>
          <h3>Where the money goes</h3>
          <p>The house keeps nothing. Rent is 4% of the asking price each round, a sale costs the seller 5%. Both go to the hopper above the shelf and fall back into the game. A slot whose owner cannot pay the rent is free again.</p>
          <p>Mabel, Otis and Pearl play at every practice table. They are not people: their moves are part of the program.</p>
          <p>At the free table the coins are worth nothing outside it. At the other one a coin is 0.001 SOL of devnet, Solana's test network: your wallet pays in, the program holds the money, and it can only go back to that wallet.</p>
          <footer>
            <a href="https://github.com/nightloom-dev/ledge" target="_blank" rel="noreferrer">Code on GitHub</a>
            <a href={PROGRAM} target="_blank" rel="noreferrer">Program on Solana</a>
            <button className="act" onClick={() => dialog.current?.close()}>Back to the table</button>
          </footer>
        </div>
      </dialog>
    </>
  )
}
