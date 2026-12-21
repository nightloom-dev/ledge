//! Coins and the pusher, in integers: the same numbers come out in the Solana program and in a browser.

use bytemuck::{Pod, Zeroable};


/// One coin diameter. Every length below is in these units.
pub const D: i32 = 1024;
pub const R: i32 = D / 2;
pub const WIDTH: i32 = 10 * D;
pub const DEPTH: i32 = 8 * D + 256;
pub const COINS: usize = 128;
pub const SLOTS: usize = 8;
const COLS: usize = 10;
const ROWS: usize = 9;
const PAIRS: usize = 420;
const PASSES: usize = 3;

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
        let mut pairs = [(0u8, 0u8); PAIRS];
        let n = self.near(&mut pairs);
        for _ in 0..PASSES {
            for &(a, b) in &pairs[..n] {
                self.part(a as usize, b as usize);
            }
            for i in 0..COINS {
                if self.value[i] == 0 { continue }
                self.x[i] = self.x[i].clamp(R as i16, (WIDTH - R) as i16);
                let back = face + R + tilt * (self.x[i] as i32 - WIDTH / 2) / WIDTH;
                self.y[i] = self.y[i].max(back as i16);
            }
        }
        for i in 0..COINS {
            if self.value[i] > 0 && self.y[i] as i32 > DEPTH {
                won[slot_at(self.x[i] as i32)] += self.value[i] as u32;
                self.value[i] = 0;
            }
        }
    }

    /// Lists coin pairs that may touch in this step, found through a grid of coin-sized cells.
    fn near(&self, pairs: &mut [(u8, u8); PAIRS]) -> usize {
        let mut head = [u8::MAX; COLS * ROWS];
        let mut next = [u8::MAX; COINS];
        let mut n = 0;
        for i in 0..COINS {
            if self.value[i] == 0 { continue }
            let (cx, cy) = ((self.x[i] >> 10) as usize, (self.y[i] >> 10) as usize);
            for gy in cy.saturating_sub(1)..=(cy + 1).min(ROWS - 1) {
                for gx in cx.saturating_sub(1)..=(cx + 1).min(COLS - 1) {
                    let mut j = head[gy * COLS + gx];
                    while j != u8::MAX {
                        let (dx, dy) = (self.x[i] as i32 - self.x[j as usize] as i32, self.y[i] as i32 - self.y[j as usize] as i32);
                        if dx * dx + dy * dy < REACH && n < PAIRS {
                            pairs[n] = (i as u8, j);
                            n += 1;
                        }
                        j = next[j as usize];
                    }
                }
            }
            let cell = cy.min(ROWS - 1) * COLS + cx.min(COLS - 1);
            next[i] = head[cell];
            head[cell] = i as u8;
        }
        n
    }

    /// Moves two overlapping coins apart, half of the overlap each.
    #[inline(always)]
    fn part(&mut self, a: usize, b: usize) {
        let (dx, dy) = (self.x[b] as i32 - self.x[a] as i32, self.y[b] as i32 - self.y[a] as i32);
        let d2 = dx * dx + dy * dy;
        if d2 >= D * D { return }
        if d2 == 0 {
            self.x[a] -= 8;
            self.x[b] += 8;
            return;
        }
        let d = root(d2 as u32) as i32;
        let half = (D - d) / 2;
        let (px, py) = (dx * half / d, dy * half / d);
        self.x[a] -= px as i16;
        self.y[a] -= py as i16;
        self.x[b] += px as i16;
        self.y[b] += py as i16;
    }
}

/// Coins closer than this (squared) are checked in every pass of the step.
const REACH: i32 = (D + 160) * (D + 160);

pub fn slot_at(x: i32) -> usize {
    (x.clamp(0, WIDTH - 1) as usize * SLOTS) / WIDTH as usize
}

/// Square root for values below D², close enough after two rounds from a good start.
#[inline(always)]
fn root(n: u32) -> u32 {
    let mut r = if n > 262_144 { 800 } else if n > 16_384 { 300 } else { 90 };
    r = (r + n / r) / 2;
    r = (r + n / r) / 2;
    r.max(1)
}
