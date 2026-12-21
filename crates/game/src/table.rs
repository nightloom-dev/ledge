//! What a table remembers. The account on chain is exactly these bytes, so field order is part of the contract.

use crate::shelf::{Shelf, SLOTS};
use bytemuck::{Pod, Zeroable};

/// Money is counted in hundredths of a coin.
pub const COIN: u32 = 100;
pub const SEATS: usize = 64;
/// `Slot::owner` when the slot is free.
pub const NOBODY: u8 = u8::MAX;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u8)]
pub enum Phase {
    /// Players drop coins and trade slots until `deadline`.
    Open = 0,
    /// Trading is closed and the random draw is on its way.
    Drawing = 1,
    /// The pusher moves, one step per `tick`.
    Pushing = 2,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct Seat {
    /// All zeroes when the seat is free.
    pub key: [u8; 32],
    pub cents: u32,
    /// Last round in which the player did something.
    pub active: u32,
}

/// One of the eight pieces of the edge. A coin that falls past it belongs to its owner.
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct Slot {
    /// What the owner asks for the slot. Anyone may buy at this price at any time.
    pub price: u32,
    /// What the owner paid.
    pub paid: u32,
    /// What fell to this owner so far.
    pub earned: u32,
    /// Seat number, or `NOBODY`.
    pub owner: u8,
    pub _pad: [u8; 3],
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct Table {
    /// Money in play: shelf + hopper + seats always add up to it.
    pub issued: u64,
    /// Money waiting to be dropped on the shelf.
    pub hopper: u64,
    /// Chain slot at which the phase may move on.
    pub deadline: u64,
    pub round: u32,
    /// How long trading stays open and how long one push step lasts, in chain slots.
    pub open_slots: u16,
    pub step_slots: u16,
    /// A practice table hands out free coins; a cash table only takes deposits.
    pub practice: u8,
    pub phase: u8,
    pub step: u8,
    /// Coins dropped by players in this round.
    pub drops: u8,
    pub reach: i16,
    pub tilt: i16,
    /// The random draw of the last push.
    pub draw: [u8; 32],
    /// Value that fell past each slot in the last push, in coins.
    pub won: [u32; SLOTS],
    pub slots: [Slot; SLOTS],
    pub seats: [Seat; SEATS],
    pub shelf: Shelf,
}

impl Table {
    pub fn phase(&self) -> Phase {
        match self.phase {
            0 => Phase::Open,
            1 => Phase::Drawing,
            _ => Phase::Pushing,
        }
    }

    pub fn seat_of(&self, key: &[u8; 32]) -> Option<usize> {
        self.seats.iter().position(|s| s.key == *key)
    }

    /// Everything the table holds right now. Equal to `issued`, or something is broken.
    pub fn held(&self) -> u64 {
        let falling: u32 = if self.phase() == Phase::Pushing { self.won.iter().sum() } else { 0 };
        let seats: u64 = self.seats.iter().map(|s| s.cents as u64).sum();
        (self.shelf.total() + falling) as u64 * COIN as u64 + self.hopper + seats
    }
}
