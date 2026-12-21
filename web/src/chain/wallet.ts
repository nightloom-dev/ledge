// The visitor's own Solana wallet, found through the Wallet Standard events every wallet extension answers.

import type { CashWallet } from '../game/feed.ts'

interface Account { address: string; publicKey: Uint8Array; chains: readonly string[] }
interface Features {
  'standard:connect': { connect(): Promise<{ accounts: readonly Account[] }> }
  'solana:signTransaction': {
    signTransaction(input: { account: Account; transaction: Uint8Array; chain: string }): Promise<readonly { signedTransaction: Uint8Array }[]>
  }
}
interface Extension { name: string; icon: string; features: Features }

const CHAIN = 'solana:devnet'
const NEEDED = ['standard:connect', 'solana:signTransaction'] as const

/** Every wallet in this browser that can sign for devnet; `changed` hears of the ones that come late. */
export function findWallets(changed: () => void): CashWallet[] {
  const found: CashWallet[] = []
  const api = {
    register(...extensions: Extension[]) {
      for (const it of extensions) {
        if (NEEDED.every(name => name in it.features) && !found.some(w => w.name === it.name)) found.push(walletOf(it))
      }
      changed()
      return () => {}
    },
  }
  addEventListener('wallet-standard:register-wallet', e => (e as CustomEvent<(a: typeof api) => void>).detail(api))
  dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: api }))
  return found
}

const walletOf = ({ name, icon, features }: Extension): CashWallet => ({
  name,
  icon,
  async connect() {
    const { accounts: [account] } = await features['standard:connect'].connect()
    if (!account) throw new Error('no account')
    return {
      publicKey: account.publicKey,
      async sign(transaction) {
        const [signed] = await features['solana:signTransaction'].signTransaction({ account, transaction, chain: CHAIN })
        return signed!.signedTransaction
      },
    }
  },
})
