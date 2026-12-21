//! Ledge on chain. The game itself (physics, money, rounds) is the `ledge-game` crate; this program checks who
//! signs, keeps the table in an account and connects it to the MagicBlock rollup and its random draws.

use anchor_lang::{prelude::*, system_program::{transfer, Transfer}};
use ephemeral_rollups_sdk::{
    anchor::ephemeral,
    cpi::DelegateConfig,
    ephem::MagicIntentBundleBuilder,
};

mod contexts;
mod refusal;
mod state;

pub use contexts::*;
pub use refusal::Refusal;
pub use state::{Purse, TableAccount, LAMPORTS_PER_CENT};

declare_id!("BAe9HAkdxZoCN3eSdhGJK7TkVdbrup9UhGjwRHRvtFtE");

#[ephemeral]
#[program]
pub mod ledge {
    use super::*;

    /// Lays out a practice table: free coins, nothing to deposit, nothing to cash out.
    pub fn open_table(ctx: Context<OpenTable>, id: u64, open_slots: u16, step_slots: u16, hopper: u32) -> Result<()> {
        ctx.accounts.lay_out(id, true, open_slots, step_slots, hopper).map(|_| ())
    }

    /// Lays out a table for real money. Whoever opens it pays for every coin on it.
    pub fn open_cash_table(ctx: Context<OpenCashTable>, id: u64, open_slots: u16, step_slots: u16, hopper: u32) -> Result<()> {
        let cents = ctx.accounts.open.lay_out(id, false, open_slots, step_slots, hopper)?;
        let (from, to) = (ctx.accounts.open.payer.to_account_info(), ctx.accounts.vault.to_account_info());
        transfer(CpiContext::new(ctx.accounts.open.system_program.key(), Transfer { from, to }), cents * LAMPORTS_PER_CENT)
    }

    /// Moves the table into the rollup, where moves cost nothing and the pusher can take a step every 100 ms.
    pub fn delegate_table(ctx: Context<DelegateTable>, id: u64) -> Result<()> {
        ctx.accounts.delegate_table(
            &ctx.accounts.payer,
            &[TABLE, id.to_le_bytes().as_ref()],
            DelegateConfig { validator: Some(ROLLUP), ..Default::default() },
        )?;
        Ok(())
    }

    /// Puts SOL into the vault of a cash table and the same amount of coins into a purse.
    pub fn deposit(ctx: Context<Deposit>, coins: u32) -> Result<()> {
        require!((1..=10_000).contains(&coins), Refusal::BadPrice);
        let cents = coins * ledge_game::COIN;
        let (table, player, wallet) = (ctx.accounts.table.key(), ctx.accounts.player.key(), ctx.accounts.wallet.key());
        ctx.accounts.purse.set_inner(Purse { table, player, wallet, cents });
        let (from, to) = (ctx.accounts.wallet.to_account_info(), ctx.accounts.vault.to_account_info());
        transfer(CpiContext::new(ctx.accounts.system_program.key(), Transfer { from, to }), cents as u64 * LAMPORTS_PER_CENT)
    }

    /// Carries the purse into the rollup, where the table is.
    pub fn delegate_purse(ctx: Context<DelegatePurse>) -> Result<()> {
        ctx.accounts.delegate_purse(
            &ctx.accounts.wallet,
            &[PURSE, ctx.accounts.table.key().as_ref(), ctx.accounts.player.key().as_ref()],
            DelegateConfig { validator: Some(ROLLUP), ..Default::default() },
        )?;
        Ok(())
    }

    /// Takes a seat at a cash table with the money from the purse.
    pub fn sit(ctx: Context<Sit>) -> Result<()> {
        let purse = &mut ctx.accounts.purse;
        ctx.accounts.table.load_mut()?.game_mut().sit(&purse.player.to_bytes(), purse.cents).map_err(Refusal::from)?;
        purse.cents = 0;
        Ok(())
    }

    /// Leaves a cash table: the money of the seat goes into the purse and the purse back to Solana.
    pub fn stand(ctx: Context<Stand>) -> Result<()> {
        let purse = &mut ctx.accounts.purse;
        match ctx.accounts.table.load_mut()?.game_mut().leave(&purse.player.to_bytes()) {
            Ok(cents) => purse.cents += cents,
            // The money never reached a seat and is still in the purse.
            Err(ledge_game::Refused::NoSeat | ledge_game::Refused::PracticeTable) => (),
            Err(refused) => return Err(Refusal::from(refused).into()),
        }
        purse.exit(&ID)?;
        MagicIntentBundleBuilder::new(
            ctx.accounts.asker.to_account_info(),
            ctx.accounts.magic_context.to_account_info(),
            ctx.accounts.magic_program.to_account_info(),
        )
        .commit_and_undelegate(&[ctx.accounts.purse.to_account_info()])
        .build_and_invoke()?;
        Ok(())
    }

    /// Pays the purse out in SOL to the wallet that paid in, and closes it.
    pub fn withdraw(ctx: Context<Withdraw>) -> Result<()> {
        let lamports = ctx.accounts.purse.cents as u64 * LAMPORTS_PER_CENT;
        let (from, to) = (ctx.accounts.vault.to_account_info(), ctx.accounts.wallet.to_account_info());
        let table = ctx.accounts.table.key();
        let seeds: &[&[u8]] = &[VAULT, table.as_ref(), &[ctx.bumps.vault]];
        transfer(CpiContext::new_with_signer(ctx.accounts.system_program.key(), Transfer { from, to }, &[seeds]), lamports)
    }

    pub fn join(ctx: Context<Play>) -> Result<()> {
        ctx.accounts.act(|game, _, key| game.join(key).map(|_| ()))
    }

    pub fn drop_coin(ctx: Context<Play>, x: u16) -> Result<()> {
        ctx.accounts.act(|game, now, key| game.drop_coin(now, key, x))
    }

    pub fn buy(ctx: Context<Play>, slot: u8, max: u32, ask: u32) -> Result<()> {
        ctx.accounts.act(|game, now, key| game.buy(now, key, slot, max, ask))
    }

    pub fn reprice(ctx: Context<Play>, slot: u8, ask: u32) -> Result<()> {
        ctx.accounts.act(|game, now, key| game.reprice(now, key, slot, ask))
    }

    /// Ends trading and asks for the random draw. Anyone may call it; a call that comes too early changes nothing.
    pub fn close(ctx: Context<Close>) -> Result<()> {
        let round = {
            let mut account = ctx.accounts.table.load_mut()?;
            let game = account.game_mut();
            if game.close(Clock::get()?.slot).is_err() { return Ok(()) }
            game.round
        };
        ctx.accounts.ask_for_draw(round)?;
        Ok(())
    }

    /// The random draw arrives. A draw for a round that is already over is taken and thrown away: failing would let
    /// the oracle send it again later, when everybody knows it.
    pub fn land(ctx: Context<Land>, randomness: [u8; 32], round: u32) -> Result<()> {
        let mut account = ctx.accounts.table.load_mut()?;
        let game = account.game_mut();
        if game.round == round {
            let _ = game.land(Clock::get()?.slot, &randomness);
        }
        Ok(())
    }

    /// Moves the pusher by the steps that are due: at most two, and only one on a full shelf, where two might not fit
    /// into a transaction. Anyone may call it; a call that comes too early changes nothing.
    pub fn tick(ctx: Context<Tick>) -> Result<()> {
        let now = Clock::get()?.slot;
        let mut account = ctx.accounts.table.load_mut()?;
        let game = account.game_mut();
        for _ in 0..if game.shelf.count() > 100 { 1 } else { 2 } {
            match game.tick(now) {
                Err(ledge_game::Refused::TooEarly) => break,
                done => done.map_err(Refusal::from)?,
            }
        }
        Ok(())
    }

    /// Writes the table as it stands to Solana; it stays in the rollup.
    pub fn checkpoint(ctx: Context<Settle>) -> Result<()> {
        ctx.accounts.bundle().commit(&[ctx.accounts.table.to_account_info()]).build_and_invoke()?;
        Ok(())
    }

    /// Writes the table to Solana and takes it out of the rollup.
    pub fn bring_home(ctx: Context<Settle>) -> Result<()> {
        ctx.accounts.bundle().commit_and_undelegate(&[ctx.accounts.table.to_account_info()]).build_and_invoke()?;
        Ok(())
    }
}
