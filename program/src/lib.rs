//! Ledge on chain. The game itself (physics, money, rounds) is the `ledge-game` crate; this program checks who
//! signs, keeps the table in an account and connects it to the MagicBlock rollup and its random draws.

use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::{
    anchor::ephemeral,
    cpi::DelegateConfig,
};

mod contexts;
mod refusal;
mod state;

pub use contexts::*;
pub use refusal::Refusal;
pub use state::TableAccount;

declare_id!("BAe9HAkdxZoCN3eSdhGJK7TkVdbrup9UhGjwRHRvtFtE");

#[ephemeral]
#[program]
pub mod ledge {
    use super::*;

    /// Lays out a practice table: free coins, nothing to deposit, nothing to cash out.
    pub fn open_table(ctx: Context<OpenTable>, id: u64, open_slots: u16, step_slots: u16, hopper: u32) -> Result<()> {
        require!(open_slots >= 50 && step_slots >= 1 && hopper <= 10_000, Refusal::BadPrice);
        let seed = ctx.accounts.table.key().to_bytes();
        let mut account = ctx.accounts.table.load_init()?;
        account.id = id;
        account.host = ctx.accounts.payer.key();
        account.game_mut().set(true, open_slots, step_slots, &seed, hopper);
        Ok(())
    }

    /// Moves the table into the rollup, where moves cost nothing and the pusher can take a step every 100 ms.
    pub fn delegate_table(ctx: Context<DelegateTable>, id: u64) -> Result<()> {
        let validator = ctx.remaining_accounts.first().map(|a| a.key());
        ctx.accounts.delegate_table(
            &ctx.accounts.payer,
            &[TABLE, id.to_le_bytes().as_ref()],
            DelegateConfig { validator, ..Default::default() },
        )?;
        Ok(())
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

    /// Moves the pusher by the steps that are due, at most two to stay within the limits of a transaction. Anyone
    /// may call it; a call that comes too early changes nothing.
    pub fn tick(ctx: Context<Tick>) -> Result<()> {
        let now = Clock::get()?.slot;
        let mut account = ctx.accounts.table.load_mut()?;
        for _ in 0..2 {
            match account.game_mut().tick(now) {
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
