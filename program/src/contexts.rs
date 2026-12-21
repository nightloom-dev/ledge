//! Accounts each instruction takes.

use crate::{instruction, Purse, Refusal, TableAccount, ID};
use anchor_lang::{prelude::*, Discriminator};
use ephemeral_rollups_sdk::{
    anchor::{commit, delegate, vrf, vrf_callback},
    ephem::MagicIntentBundleBuilder,
    vrf::{
        consts::{program_identity_pubkey, DEFAULT_EPHEMERAL_QUEUE, DEFAULT_QUEUE},
        instructions::{create_request_randomness_ix_const, RequestRandomnessParams},
        types::SerializableAccountMeta,
    },
};
use ledge_game::{Refused, Table};

/// The MagicBlock validator that runs the tables. Fixed, because whoever runs a rollup decides what it writes back.
pub const ROLLUP: Pubkey = pubkey!("MEUGGrYPxKk17hCr7wpT6s8dtNokZj5U2L57vjYMS8e");
pub const TABLE: &[u8] = b"table";
/// Holds the SOL of a cash table.
pub const VAULT: &[u8] = b"vault";
pub const PURSE: &[u8] = b"purse";
const VRF_CALLER: Pubkey = program_identity_pubkey(&ID);

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct OpenTable<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(
        init, payer = payer, space = 8 + std::mem::size_of::<TableAccount>(),
        seeds = [TABLE, id.to_le_bytes().as_ref()], bump
    )]
    pub table: AccountLoader<'info, TableAccount>,
    pub system_program: Program<'info, System>,
}

impl OpenTable<'_> {
    /// Returns the money on the new table, in hundredths of a coin.
    pub(crate) fn lay_out(&self, id: u64, practice: bool, open_slots: u16, step_slots: u16, hopper: u32) -> Result<u64> {
        require!(open_slots >= 50 && step_slots >= 1 && hopper <= 10_000, Refusal::BadPrice);
        let seed = self.table.key().to_bytes();
        let mut account = self.table.load_init()?;
        account.id = id;
        account.host = self.payer.key();
        let game = account.game_mut();
        game.set(practice, open_slots, step_slots, &seed, hopper);
        Ok(game.issued)
    }
}

#[delegate]
#[derive(Accounts)]
#[instruction(id: u64)]
pub struct DelegateTable<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: the seeds; delegation fails unless this program owns the account
    #[account(mut, del, seeds = [TABLE, id.to_le_bytes().as_ref()], bump)]
    pub table: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct OpenCashTable<'info> {
    pub open: OpenTable<'info>,
    #[account(mut, seeds = [VAULT, open.table.key().as_ref()], bump)]
    pub vault: SystemAccount<'info>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub wallet: Signer<'info>,
    pub player: Signer<'info>,
    /// CHECK: only its address is used; `sit` checks that it is a table
    pub table: UncheckedAccount<'info>,
    #[account(init, payer = wallet, space = 8 + Purse::INIT_SPACE, seeds = [PURSE, table.key().as_ref(), player.key().as_ref()], bump)]
    pub purse: Account<'info, Purse>,
    #[account(mut, seeds = [VAULT, table.key().as_ref()], bump)]
    pub vault: SystemAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[delegate]
#[derive(Accounts)]
pub struct DelegatePurse<'info> {
    #[account(mut)]
    pub wallet: Signer<'info>,
    pub player: Signer<'info>,
    /// CHECK: only its address is used
    pub table: UncheckedAccount<'info>,
    /// CHECK: the seeds; delegation fails unless this program owns the account
    #[account(mut, del, seeds = [PURSE, table.key().as_ref(), player.key().as_ref()], bump)]
    pub purse: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Sit<'info> {
    pub player: Signer<'info>,
    #[account(mut)]
    pub table: AccountLoader<'info, TableAccount>,
    #[account(mut, has_one = player, has_one = table)]
    pub purse: Account<'info, Purse>,
}

/// The wallet may ask too, so that a lost browser key costs nobody their money.
#[commit]
#[derive(Accounts)]
pub struct Stand<'info> {
    #[account(mut, constraint = [purse.player, purse.wallet].contains(asker.key) @ Refusal::NotYours)]
    pub asker: Signer<'info>,
    #[account(mut)]
    pub table: AccountLoader<'info, TableAccount>,
    #[account(mut, has_one = table)]
    pub purse: Account<'info, Purse>,
}

/// Anybody may ask: the money goes to the wallet it came from.
#[derive(Accounts)]
pub struct Withdraw<'info> {
    /// CHECK: the wallet of the purse
    #[account(mut)]
    pub wallet: UncheckedAccount<'info>,
    /// CHECK: only its address is used
    pub table: UncheckedAccount<'info>,
    #[account(mut, close = wallet, has_one = wallet, has_one = table)]
    pub purse: Account<'info, Purse>,
    #[account(mut, seeds = [VAULT, table.key().as_ref()], bump)]
    pub vault: SystemAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Play<'info> {
    pub player: Signer<'info>,
    #[account(mut)]
    pub table: AccountLoader<'info, TableAccount>,
}

impl Play<'_> {
    pub(crate) fn act(&self, play: impl FnOnce(&mut Table, u64, &[u8; 32]) -> std::result::Result<(), Refused>) -> Result<()> {
        let now = Clock::get()?.slot;
        play(self.table.load_mut()?.game_mut(), now, &self.player.key().to_bytes()).map_err(|r| Refusal::from(r).into())
    }
}

#[vrf]
#[derive(Accounts)]
pub struct Close<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut)]
    pub table: AccountLoader<'info, TableAccount>,
    /// CHECK: the queues of the real oracle only; anyone can answer the test ones
    #[account(mut, constraint = [DEFAULT_QUEUE, DEFAULT_EPHEMERAL_QUEUE].contains(oracle_queue.key))]
    pub oracle_queue: UncheckedAccount<'info>,
}

impl<'info> Close<'info> {
    /// The oracle answers by calling `land` with 32 random bytes and the round they were asked for.
    pub(crate) fn ask_for_draw(&self, round: u32) -> Result<()> {
        let table = self.table.key();
        let mut caller_seed = table.to_bytes();
        caller_seed[..4].copy_from_slice(&round.to_le_bytes());
        let request = create_request_randomness_ix_const(
            RequestRandomnessParams {
                payer: self.payer.key(),
                oracle_queue: self.oracle_queue.key(),
                callback_program_id: ID,
                callback_discriminator: instruction::Land::DISCRIMINATOR.to_vec(),
                caller_seed,
                accounts_metas: Some(vec![SerializableAccountMeta { pubkey: table, is_signer: false, is_writable: true }]),
                callback_args: Some(round.to_le_bytes().to_vec()),
                ..Default::default()
            },
            VRF_CALLER,
        );
        self.invoke_signed_vrf(&self.payer.to_account_info(), &request)?;
        Ok(())
    }
}

#[vrf_callback]
#[derive(Accounts)]
pub struct Land<'info> {
    #[account(mut)]
    pub table: AccountLoader<'info, TableAccount>,
}

#[derive(Accounts)]
pub struct Tick<'info> {
    #[account(mut)]
    pub table: AccountLoader<'info, TableAccount>,
}

#[commit]
#[derive(Accounts)]
pub struct Settle<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut, constraint = table.load()?.host == payer.key())]
    pub table: AccountLoader<'info, TableAccount>,
}

impl<'info> Settle<'info> {
    pub(crate) fn bundle(&self) -> MagicIntentBundleBuilder<'info> {
        MagicIntentBundleBuilder::new(
            self.payer.to_account_info(),
            self.magic_context.to_account_info(),
            self.magic_program.to_account_info(),
        )
    }
}
