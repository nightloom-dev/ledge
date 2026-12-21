use anchor_lang::prelude::*;
use ledge_game::Table;

const TABLE_BYTES: usize = std::mem::size_of::<Table>();

/// The game comes first, byte for byte as in the `ledge-game` crate, so a browser can hand it to the same code.
#[account(zero_copy)]
pub struct TableAccount {
    game: [u8; TABLE_BYTES],
    pub id: u64,
    pub host: Pubkey,
}

/// Money on its way between Solana and a cash table: deposited on Solana, carried into the rollup, brought back out.
#[account]
#[derive(InitSpace)]
pub struct Purse {
    pub table: Pubkey,
    /// The key that plays. It never holds SOL and cannot send the money anywhere but to `wallet`.
    pub player: Pubkey,
    /// Paid in, and is the only one to be paid out.
    pub wallet: Pubkey,
    pub cents: u32,
}

/// One coin of a cash table is 0.001 SOL.
pub const LAMPORTS_PER_CENT: u64 = 1_000_000 / ledge_game::COIN as u64;

impl TableAccount {
    pub fn game_mut(&mut self) -> &mut Table {
        bytemuck::from_bytes_mut(&mut self.game)
    }
}
