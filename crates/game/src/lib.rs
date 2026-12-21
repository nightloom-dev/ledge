//! Ledge: the whole game with no blockchain in it.
//!
//! The Solana program and the browser both run this crate, so a browser can replay any push and get the same coins.
#![cfg_attr(not(test), no_std)]

mod regulars;
mod rules;
mod shelf;
mod table;
#[cfg(target_arch = "wasm32")]
mod wasm;

pub use regulars::REGULARS;
pub use rules::{face_at, Refused, PUSH_STEPS};
pub use shelf::{slot_at, Shelf, COINS, D, DEPTH, R, SLOTS, WIDTH};
pub use table::{Phase, Seat, Slot, Table, COIN, NOBODY, SEATS};
