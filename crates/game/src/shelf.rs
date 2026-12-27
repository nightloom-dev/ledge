//! Coins and the pusher, in integers: the same numbers come out in the Solana program and in a browser.

use bytemuck::{Pod, Zeroable};

/// One coin diameter. Every length below is in these units.
pub const D: i32 = 1024;
pub const R: i32 = D / 2;
pub const WIDTH: i32 = 10 * D;
pub const DEPTH: i32 = 8 * D + 256;
pub const COINS: usize = 128;
pub const SLOTS: usize = 8;
const COLS: usize = 12;
const ROWS: usize = 11;
const PAIRS: usize = 420;
const PASSES: usize = 3;
/// Coins closer than this are looked at in every pass of a step.
const NEAR: i32 = D + 160;
const NONE: u8 = u8::MAX;

/// Coins on the shelf. `value == 0` marks a free place.
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct Shelf {
    pub x: [i16; COINS],
    pub y: [i16; COINS],
    pub value: [u8; COINS],
}

impl Shelf {
    pub const EMPTY: Self = Self { x: [0; COINS], y: [0; COINS], value: [0; COINS] };

    pub fn count(&self) -> usize {
        self.value.iter().filter(|v| **v > 0).count()
    }

    pub fn total(&self) -> u32 {
        self.value.iter().map(|v| *v as u32).sum()
    }

    /// Puts a coin on the shelf. Returns false when all places are taken.
    pub fn put(&mut self, x: i32, y: i32, value: u8) -> bool {
        let Some(i) = self.value.iter().position(|v| *v == 0) else { return false };
        self.x[i] = x.clamp(R, WIDTH - R) as i16;
        self.y[i] = y.clamp(R, DEPTH) as i16;
        self.value[i] = value;
        true
    }

    /// One step with the middle of the pusher at `face`, its right end `tilt` further out than its left end.
    /// Adds the value that fell past the edge to `won`, per slot.
    pub fn step(&mut self, face: i32, tilt: i32, won: &mut [u32; SLOTS]) {
        let mut pile = Pile::of(self);
        pile.find_neighbours();
        for _ in 0..PASSES {
            pile.part_neighbours();
            pile.hold(face + R, tilt);
        }
        for coin in &pile.coins[..pile.len] {
            let i = coin.place as usize;
            self.x[i] = coin.x;
            self.y[i] = coin.y;
            if coin.y as i32 > DEPTH {
                won[slot_at(coin.x as i32)] += self.value[i] as u32;
                self.value[i] = 0;
            }
        }
    }
}

#[derive(Clone, Copy)]
struct Coin {
    x: i16,
    y: i16,
    /// Index on the shelf.
    place: u8,
}

/// The coins of one step, side by side and without gaps: a step has to fit into a Solana transaction.
struct Pile {
    coins: [Coin; COINS],
    len: usize,
    pairs: [(u8, u8); PAIRS],
    paired: usize,
}

impl Pile {
    fn of(shelf: &Shelf) -> Self {
        let mut pile = Self { coins: [Coin { x: 0, y: 0, place: 0 }; COINS], len: 0, pairs: [(0, 0); PAIRS], paired: 0 };
        for i in (0..COINS).filter(|i| shelf.value[*i] > 0) {
            pile.coins[pile.len] = Coin { x: shelf.x[i], y: shelf.y[i], place: i as u8 };
            pile.len += 1;
        }
        pile
    }

    /// Lists coins that may touch in this step, found through a grid of coin-sized cells. Each coin looks at the
    /// coins that came before it.
    fn find_neighbours(&mut self) {
        let mut newest = [NONE; COLS * ROWS];
        let mut before = [NONE; COINS];
        for i in 0..self.len {
            let Coin { x, y, .. } = self.coins[i];
            // One empty column and row around the shelf save the checks at its borders.
            let cell = ((y >> 10) as usize).min(ROWS - 3) * COLS + (x >> 10) as usize + COLS + 1;
            for near in [cell - COLS - 1, cell - COLS, cell - COLS + 1, cell - 1, cell, cell + 1, cell + COLS - 1, cell + COLS, cell + COLS + 1] {
                let mut j = newest[near];
                while j != NONE {
                    let other = self.coins[j as usize];
                    let (dx, dy) = (x as i32 - other.x as i32, y as i32 - other.y as i32);
                    if dx * dx + dy * dy < NEAR * NEAR && self.paired < PAIRS {
                        self.pairs[self.paired] = (i as u8, j);
                        self.paired += 1;
                    }
                    j = before[j as usize];
                }
            }
            before[i] = newest[cell];
            newest[cell] = i as u8;
        }
    }

    /// Moves overlapping coins apart, half of the overlap each.
    fn part_neighbours(&mut self) {
        for &(a, b) in &self.pairs[..self.paired] {
            let (one, two) = (self.coins[a as usize], self.coins[b as usize]);
            let (dx, dy) = (two.x as i32 - one.x as i32, two.y as i32 - one.y as i32);
            let square = dx * dx + dy * dy;
            if square >= D * D { continue }
            // Two coins in exactly the same spot need some direction to part in.
            let (dx, dy) = if square == 0 { (16, 0) } else { (dx, dy) };
            // The distance by one Newton step from D: exact where coins touch, a little long where they overlap deeply.
            let distance = (square + D * D) as u32 / (2 * D as u32);
            // Unsigned on purpose: the chain has no instruction for signed division.
            let push = (((D as u32 - distance) << 11) / distance) as i32;
            let (px, py) = (over_4096(dx * push), over_4096(dy * push));
            self.coins[a as usize].x -= px;
            self.coins[a as usize].y -= py;
            self.coins[b as usize].x += px;
            self.coins[b as usize].y += py;
        }
    }

    /// Keeps coins between the side walls and in front of the pusher.
    fn hold(&mut self, back: i32, tilt: i32) {
        // The pusher never gets further than this, so the coins past it need no division.
        let reach = back + tilt.abs() / 2;
        for coin in &mut self.coins[..self.len] {
            coin.x = coin.x.clamp(R as i16, (WIDTH - R) as i16);
            if coin.y as i32 >= reach { continue }
            let lean = tilt * (coin.x as i32 - WIDTH / 2);
            // Unsigned here too.
            let part = (lean.unsigned_abs() / WIDTH as u32) as i32;
            coin.y = coin.y.max((back + if lean < 0 { -part } else { part }) as i16);
        }
    }
}

/// `value / 4096`, rounded towards zero like the division, but with shifts: the chain has no instruction for signed
/// division.
fn over_4096(value: i32) -> i16 {
    ((value + ((value >> 31) & 4095)) >> 12) as i16
}

pub fn slot_at(x: i32) -> usize {
    (x.clamp(0, WIDTH - 1) as usize * SLOTS) / WIDTH as usize
}
