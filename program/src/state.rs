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

impl TableAccount {
    pub fn game_mut(&mut self) -> &mut Table {
        bytemuck::from_bytes_mut(&mut self.game)
    }
}
