//! Three regulars who live at every practice table, so that nobody plays alone. They are part of the rules: what they
//! do follows from the table and the last random draw, and anybody can work it out again.

use crate::shelf::{slot_at, D, DEPTH, SLOTS, WIDTH};
use crate::rules::FREE_SLOT;
use crate::table::{Table, COIN};

pub const REGULARS: [&[u8; 32]; 3] =
    [b"regular of the house: Mabel     ", b"regular of the house: Otis      ", b"regular of the house: Pearl     "];

/// A coin counts for a slot from this distance to the edge on.
const NEAR_EDGE: i32 = 3 * D;
/// They leave room for others: two slots each at most, the poorest is given up for a better one, and what they win beyond
/// this much goes back into the hopper.
const MOST_SLOTS: usize = 2;
const MOST_CENTS: u32 = 60 * COIN;

impl Table {
    /// One look at one slot each, at the start of a round: buy it if it is cheap, price it anew if it is theirs, and
    /// drop a coin: a big one when they are rich. Between two looks their prices get old, and that is the chance of the other players.
    pub(crate) fn regulars(&mut self, now: u64) {
        let worth = self.worth();
        for (n, key) in REGULARS.into_iter().enumerate() {
            let Ok(seat) = self.join(key) else { continue };
            let extra = self.seats[seat].cents.saturating_sub(MOST_CENTS);
            self.seats[seat].cents -= extra;
            self.hopper += extra as u64;
            let dice = self.draw[28 + n] as u32;
            let (slot, mood) = (dice % SLOTS as u32, dice / SLOTS as u32);
            let fair = COIN + 2 * worth[slot as usize];
            let ask = fair + fair * mood / 32;
            let Some(place) = self.slots.get(slot as usize) else { continue };
            // A move that the rules turn down is simply not made.
            if place.owner as usize == seat {
                let _ = self.reprice(now, key, slot as u8, ask);
            } else if place.price < fair {
                let owned = || (0..SLOTS).filter(|i| self.slots[*i].owner as usize == seat);
                let poorest = owned().min_by_key(|i| worth[*i]).filter(|_| owned().count() >= MOST_SLOTS);
                match poorest {
                    Some(own) if worth[own] >= worth[slot as usize] => {}
                    _ => if self.buy(now, key, slot as u8, fair, ask).is_ok() {
                        if let Some(own) = poorest { self.slots[own] = FREE_SLOT }
                    }
                }
            }
            let coins = match self.seats[seat].cents / COIN {
                _ if mood % 3 > 0 => 1,
                50.. => 20,
                30.. => 5,
                _ => 1,
            };
            let _ = self.drop_worth(now, key, (dice.reverse_bits() >> 24) as u16 * (WIDTH / 256) as u16, coins);
        }
    }

    /// What lies near the edge above each slot, in hundredths of a coin: the closer to the edge, the more it counts.
    fn worth(&self) -> [u32; SLOTS] {
        let mut worth = [0; SLOTS];
        for i in 0..self.shelf.value.len() {
            let over = self.shelf.y[i] as i32 - (DEPTH - NEAR_EDGE);
            if self.shelf.value[i] > 0 && over > 0 {
                worth[slot_at(self.shelf.x[i] as i32)] += self.shelf.value[i] as u32 * COIN * over as u32 / NEAR_EDGE as u32 / 2;
            }
        }
        worth
    }
}
