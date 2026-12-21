//! What players and the clock may do to a table.

use crate::shelf::{Shelf, R, SLOTS, WIDTH};
use crate::table::{Phase, Seat, Slot, Table, COIN, NOBODY};

/// Coins a practice table gives to a newcomer.
const GIFT: u32 = 20 * COIN;
/// Price of a slot that has no owner.
const FLOOR: u32 = COIN;
const MAX_PRICE: u32 = 10_000 * COIN;
/// Share of every sale and of every asking price (per round) that goes back to the shelf, in percent.
const SALE_FEE: u32 = 5;
const RENT: u32 = 4;
const MAX_DROPS: u8 = 16;
const HOPPER_DROPS: usize = 6;
/// A practice seat may be taken over after this many rounds of silence.
const IDLE_ROUNDS: u32 = 40;
/// Chain slots to wait for a random draw before asking again.
const DRAW_TIMEOUT: u64 = 400;

/// The pusher moves out over `OUT` steps, then the pile settles.
const OUT: i32 = 14;
pub const PUSH_STEPS: u8 = 18;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Refused {
    Closed,
    TableFull,
    NoSeat,
    NoSuchSlot,
    TooPoor,
    TooExpensive,
    BadPrice,
    AlreadyYours,
    NotYours,
    ShelfFull,
    TooEarly,
    CashTable,
    PracticeTable,
    /// Money in play does not add up. Never happens while the rules are right.
    Broken,
}

pub fn face_at(step: u8, reach: i16) -> i32 {
    reach as i32 * (step as i32 + 1).min(OUT) / OUT
}

impl Table {
    /// Lays out a new table: `coins` on the shelf and `hopper` coins above it.
    pub fn set(&mut self, practice: bool, open_slots: u16, step_slots: u16, seed: &[u8; 32], hopper: u32) {
        self.practice = practice as u8;
        self.open_slots = open_slots;
        self.step_slots = step_slots;
        self.slots = [FREE_SLOT; SLOTS];
        self.shelf = Shelf::EMPTY;
        for row in 0..8usize {
            for col in 0..9usize {
                let r = seed[(row * 9 + col) % 32] as i32;
                let x = R + 40 + col as i32 * 1080 + if row % 2 == 1 { 540 } else { 0 } + r % 41 - 20;
                let value = match row * 9 + col { 31 | 50 => 20, n if n % 13 == 4 => 5, _ => 1 };
                self.shelf.put(x, R + 700 + row as i32 * 950 + r % 61 - 30, value);
            }
        }
        self.hopper = hopper as u64 * COIN as u64;
        self.issued = self.held();
    }

    /// Practice table: takes a seat with free coins, or refills the seat of a player who went broke.
    pub fn join(&mut self, key: &[u8; 32]) -> Result<usize, Refused> {
        if self.practice == 0 { return Err(Refused::CashTable) }
        let seat = self.seat_or_new(key)?;
        if self.seats[seat].cents < COIN && !self.owns_any(seat) {
            let gift = GIFT - self.seats[seat].cents;
            self.seats[seat].cents += gift;
            self.issued += gift as u64;
        }
        self.seats[seat].active = self.round;
        Ok(seat)
    }

    /// Cash table: brings deposited money to the table.
    pub fn sit(&mut self, key: &[u8; 32], cents: u32) -> Result<(), Refused> {
        if self.practice != 0 { return Err(Refused::PracticeTable) }
        let seat = self.seat_or_new(key)?;
        self.seats[seat].cents = self.seats[seat].cents.checked_add(cents).ok_or(Refused::BadPrice)?;
        self.seats[seat].active = self.round;
        self.issued += cents as u64;
        Ok(())
    }

    /// Cash table: gives up slots and the seat, returns the money to take home.
    pub fn leave(&mut self, key: &[u8; 32]) -> Result<u32, Refused> {
        if self.practice != 0 { return Err(Refused::PracticeTable) }
        let seat = self.seat_of(key).ok_or(Refused::NoSeat)?;
        if self.phase() == Phase::Pushing && self.owns_any(seat) { return Err(Refused::Closed) }
        let cents = self.seats[seat].cents;
        for slot in self.slots.iter_mut().filter(|s| s.owner as usize == seat) { *slot = FREE_SLOT }
        self.seats[seat] = Seat { key: [0; 32], cents: 0, active: 0 };
        self.issued -= cents as u64;
        Ok(cents)
    }

    pub fn drop_coin(&mut self, now: u64, key: &[u8; 32], x: u16) -> Result<(), Refused> {
        self.drop_worth(now, key, x, 1)
    }

    /// Players drop single coins; the regulars may drop bigger ones.
    pub(crate) fn drop_worth(&mut self, now: u64, key: &[u8; 32], x: u16, coins: u8) -> Result<(), Refused> {
        let seat = self.player(now, key)?;
        let cost = coins as u32 * COIN;
        if self.seats[seat].cents < cost { return Err(Refused::TooPoor) }
        if self.drops >= MAX_DROPS { return Err(Refused::ShelfFull) }
        let y = R + (self.drops as i32 % 3) * 260;
        if !self.shelf.put(x as i32, y, coins) { return Err(Refused::ShelfFull) }
        self.drops += 1;
        self.seats[seat].cents -= cost;
        Ok(())
    }

    /// Buys a slot at the price it asks, if that is at most `max`, and offers it on at `ask`.
    pub fn buy(&mut self, now: u64, key: &[u8; 32], slot: u8, max: u32, ask: u32) -> Result<(), Refused> {
        let seat = self.player(now, key)?;
        let Slot { price, owner, .. } = *self.slots.get(slot as usize).ok_or(Refused::NoSuchSlot)?;
        if !(FLOOR..=MAX_PRICE).contains(&ask) { return Err(Refused::BadPrice) }
        if owner as usize == seat { return Err(Refused::AlreadyYours) }
        if price > max { return Err(Refused::TooExpensive) }
        if self.seats[seat].cents < price { return Err(Refused::TooPoor) }
        self.seats[seat].cents -= price;
        let fee = if owner == NOBODY { price } else { price * SALE_FEE / 100 };
        if owner != NOBODY { self.seats[owner as usize].cents += price - fee }
        self.hopper += fee as u64;
        self.slots[slot as usize] = Slot { price: ask, paid: price, earned: 0, owner: seat as u8, _pad: [0; 3] };
        Ok(())
    }

    /// Offers a slot at another price. Going down costs the rent on the difference right away; otherwise an owner could
    /// ask a price nobody pays and drop it just before the rent is due.
    pub fn reprice(&mut self, now: u64, key: &[u8; 32], slot: u8, ask: u32) -> Result<(), Refused> {
        let seat = self.player(now, key)?;
        let slot = self.slots.get_mut(slot as usize).ok_or(Refused::NoSuchSlot)?;
        if !(FLOOR..=MAX_PRICE).contains(&ask) { return Err(Refused::BadPrice) }
        if slot.owner as usize != seat { return Err(Refused::NotYours) }
        let rent = slot.price.saturating_sub(ask) * RENT / 100;
        let left = self.seats[seat].cents.checked_sub(rent).ok_or(Refused::TooPoor)?;
        self.seats[seat].cents = left;
        self.hopper += rent as u64;
        slot.price = ask;
        Ok(())
    }

    /// Trading is over: from here nobody can act until the pusher has moved. Asks again if a draw got lost.
    pub fn close(&mut self, now: u64) -> Result<(), Refused> {
        if self.phase() == Phase::Pushing || now < self.deadline { return Err(Refused::TooEarly) }
        self.phase = Phase::Drawing as u8;
        self.deadline = now + DRAW_TIMEOUT;
        Ok(())
    }

    /// The random draw decides how far the pusher goes, how it tilts and where the hopper coins land.
    pub fn land(&mut self, now: u64, draw: &[u8; 32]) -> Result<(), Refused> {
        if self.phase() != Phase::Drawing { return Err(Refused::TooEarly) }
        let word = |i: usize| u16::from_le_bytes([draw[i], draw[i + 1]]) as i32;
        self.draw = *draw;
        self.reach = (900 + word(0) % 1024) as i16;
        self.tilt = (word(2) % 801 - 400) as i16;
        self.won = [0; SLOTS];
        for k in 0..HOPPER_DROPS {
            let i = 4 + k * 4;
            let value = match draw[i + 2] {
                0..=20 if self.hopper >= 60 * COIN as u64 => 20,
                21..=80 if self.hopper >= 15 * COIN as u64 => 5,
                _ => 1,
            };
            let cost = value as u64 * COIN as u64;
            if self.hopper < cost || !self.shelf.put(word(i) % WIDTH, R + draw[i + 3] as i32 * 2, value) { break }
            self.hopper -= cost;
        }
        self.phase = Phase::Pushing as u8;
        self.step = 0;
        self.deadline = now + self.step_slots as u64;
        Ok(())
    }

    /// Moves the pusher by one step. The last step pays out and opens the next round. Steps keep to their times: when
    /// one comes late, the next one is due the sooner.
    pub fn tick(&mut self, now: u64) -> Result<(), Refused> {
        if self.phase() != Phase::Pushing || now < self.deadline { return Err(Refused::TooEarly) }
        self.shelf.step(face_at(self.step, self.reach), self.tilt as i32, &mut self.won);
        self.step += 1;
        self.deadline += self.step_slots as u64;
        if self.step == PUSH_STEPS { self.settle(now)? }
        Ok(())
    }

    fn settle(&mut self, now: u64) -> Result<(), Refused> {
        for (slot, won) in self.slots.iter_mut().zip(self.won) {
            let cents = won * COIN;
            if slot.owner == NOBODY {
                self.hopper += cents as u64;
                continue;
            }
            let seat = &mut self.seats[slot.owner as usize];
            seat.cents += cents;
            slot.earned += cents;
        }
        for slot in self.slots.iter_mut().filter(|s| s.owner != NOBODY) {
            let seat = &mut self.seats[slot.owner as usize];
            let rent = slot.price * RENT / 100;
            let paid = rent.min(seat.cents);
            seat.cents -= paid;
            self.hopper += paid as u64;
            if paid < rent { *slot = FREE_SLOT }
        }
        self.round += 1;
        self.drops = 0;
        self.phase = Phase::Open as u8;
        self.deadline = now + self.open_slots as u64;
        if self.practice != 0 {
            self.sweep();
            self.regulars(now);
        }
        if self.held() != self.issued { return Err(Refused::Broken) }
        Ok(())
    }

    /// The seat of a player who may act right now.
    fn player(&mut self, now: u64, key: &[u8; 32]) -> Result<usize, Refused> {
        if self.phase() != Phase::Open || now >= self.deadline { return Err(Refused::Closed) }
        let seat = self.seat_of(key).ok_or(Refused::NoSeat)?;
        self.seats[seat].active = self.round;
        Ok(seat)
    }

    /// Practice table: what a player who is long gone left behind goes back into the game. One seat a round.
    fn sweep(&mut self) {
        let seat = self.round as usize % self.seats.len();
        if !self.idle(seat) { return }
        self.hopper += self.seats[seat].cents as u64;
        self.seats[seat] = Seat { key: [0; 32], cents: 0, active: 0 };
    }

    fn idle(&self, seat: usize) -> bool {
        self.seats[seat].key != [0; 32] && !self.owns_any(seat) && self.seats[seat].active + IDLE_ROUNDS < self.round
    }

    fn owns_any(&self, seat: usize) -> bool {
        self.slots.iter().any(|s| s.owner as usize == seat)
    }

    fn seat_or_new(&mut self, key: &[u8; 32]) -> Result<usize, Refused> {
        if *key == [0; 32] { return Err(Refused::NoSeat) }
        if let Some(seat) = self.seat_of(key) { return Ok(seat) }
        let seat = match self.seat_of(&[0; 32]) {
            Some(free) => free,
            // At a cash table only a seat with nothing on it and no slot may go to somebody else.
            None => (0..self.seats.len())
                .filter(|i| if self.practice != 0 { self.idle(*i) } else { self.seats[*i].cents == 0 && !self.owns_any(*i) })
                .min_by_key(|i| self.seats[*i].active)
                .ok_or(Refused::TableFull)?,
        };
        self.hopper += self.seats[seat].cents as u64;
        self.seats[seat] = Seat { key: *key, cents: 0, active: self.round };
        Ok(seat)
    }
}

pub(crate) const FREE_SLOT: Slot = Slot { price: FLOOR, paid: 0, earned: 0, owner: NOBODY, _pad: [0; 3] };
