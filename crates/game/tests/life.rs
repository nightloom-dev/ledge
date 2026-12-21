//! How a practice table lives with nobody but the regulars and one player who drops coins.

use bytemuck::Zeroable;
use ledge_game::*;

#[test]
fn a_table_with_regulars_stays_alive() {
    let mut seed = 0x2545F4914F6CDD1Du64;
    let mut dice = || -> [u8; 32] {
        core::array::from_fn(|_| { seed ^= seed << 13; seed ^= seed >> 7; seed ^= seed << 17; (seed >> 24) as u8 })
    };
    let mut t = Table::zeroed();
    t.set(true, 500, 11, &dice(), 200);
    let (mut rubies, mut greens) = (0, 0);
    let (mut fell, mut coins, mut owned, mut asks, mut sales, mut least) = (0, 0, 0, 0u64, 0, COINS);
    const ROUNDS: u32 = 2000;
    for _ in 0..ROUNDS {
        t.close(t.deadline).unwrap();
        t.land(t.deadline, &dice()).unwrap();
        let before = t.slots;
        while t.phase() == Phase::Pushing { t.tick(t.deadline).unwrap() }
        fell += t.won.iter().sum::<u32>();
        coins += t.shelf.count();
        rubies += t.shelf.value.iter().filter(|v| **v == 20).count();
        greens += t.shelf.value.iter().filter(|v| **v == 5).count();
        least = least.min(t.shelf.count());
        owned += t.slots.iter().filter(|s| s.owner != NOBODY).count();
        asks += t.slots.iter().filter(|s| s.owner != NOBODY).map(|s| s.price as u64).sum::<u64>();
        sales += t.slots.iter().zip(before).filter(|(a, b)| a.owner != b.owner && a.owner != NOBODY).count();
    }
    let per_round = |n: f64| n / ROUNDS as f64;
    println!(
        "fell {:.1} coins, shelf {:.0} (least {least}), {:.1} slots owned at {:.1} coins, {:.2} sales a round, hopper {}, in play {}, regulars {:?}",
        per_round(fell as f64), per_round(coins as f64), per_round(owned as f64), asks as f64 / owned as f64 / 100.0,
        per_round(sales as f64), t.hopper / 100, t.issued / 100, REGULARS.map(|k| t.seats[t.seat_of(k).unwrap()].cents / 100)
    );
    println!("rubies {:.1}, greens {:.1}", per_round(rubies as f64), per_round(greens as f64));
    assert!(least > 45 && t.shelf.count() < 115);
    // The regulars trade among themselves, and a newcomer finds room and a chance.
    assert!(per_round(sales as f64) > 0.3 && per_round(owned as f64) < 6.5);
    assert!(REGULARS.iter().all(|k| t.seats[t.seat_of(k).unwrap()].cents < 100 * COIN));
}
