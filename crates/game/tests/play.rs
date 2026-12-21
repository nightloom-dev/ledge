use bytemuck::Zeroable;
use ledge_game::*;

struct Dice(u64);
impl Dice {
    fn roll(&mut self, n: u32) -> u32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 20) as u32 % n
    }
    fn bytes(&mut self) -> [u8; 32] { core::array::from_fn(|_| self.roll(256) as u8) }
}

fn table(practice: bool, dice: &mut Dice) -> Table {
    let mut t = Table::zeroed();
    t.set(practice, 300, 10, &dice.bytes(), 200);
    t
}

/// Closes trading, draws and pushes. Returns the time at which the next round is open.
fn push(t: &mut Table, dice: &mut Dice) -> u64 {
    let now = t.deadline;
    t.close(now).unwrap();
    t.land(now, &dice.bytes()).unwrap();
    while t.phase() == Phase::Pushing { t.tick(t.deadline).unwrap() }
    t.deadline - 1
}

#[test]
fn money_always_adds_up() {
    let mut dice = Dice(88172645463325252);
    let mut t = table(true, &mut dice);
    let keys: Vec<[u8; 32]> = (0..90).map(|_| dice.bytes()).collect();
    for _ in 0..3000 {
        let now = push(&mut t, &mut dice);
        for _ in 0..dice.roll(20) {
            let key = &keys[dice.roll(90) as usize];
            let _ = t.join(key);
            let _ = t.drop_coin(now, key, dice.roll(65536) as u16);
            let _ = t.buy(now, key, dice.roll(9) as u8, dice.roll(4000), dice.roll(5000));
            let _ = t.reprice(now, key, dice.roll(9) as u8, dice.roll(1_100_000));
            assert_eq!(t.held(), t.issued);
        }
    }
    assert!(t.shelf.count() > 40, "shelf ran dry: {}", t.shelf.count());
}

#[test]
fn a_fallen_coin_belongs_to_the_owner_of_the_slot() {
    let mut dice = Dice(7);
    let mut t = table(false, &mut dice);
    let now = push(&mut t, &mut dice);
    let key = [1; 32];
    t.sit(&key, 2000).unwrap();
    for slot in 0..8 { t.buy(now, &key, slot, 100, 100).unwrap() }
    let before = t.seats[t.seat_of(&key).unwrap()].cents;
    push(&mut t, &mut dice);
    let won: u32 = t.won.iter().sum();
    assert!(won > 0);
    assert_eq!(t.seats[t.seat_of(&key).unwrap()].cents, before + won * COIN - 8 * 4);
}

#[test]
fn a_sale_pays_the_seller_and_keeps_the_ask() {
    let mut dice = Dice(9);
    let mut t = table(true, &mut dice);
    let now = push(&mut t, &mut dice);
    let (ann, bob) = ([1; 32], [2; 32]);
    let a = t.join(&ann).unwrap();
    let b = t.join(&bob).unwrap();
    t.buy(now, &ann, 3, 100, 1000).unwrap();
    assert_eq!(t.buy(now, &bob, 3, 999, 1500), Err(Refused::TooExpensive));
    t.buy(now, &bob, 3, 1000, 1500).unwrap();
    assert_eq!((t.seats[a].cents, t.seats[b].cents), (1900 + 950, 1000));
    assert_eq!((t.slots[3].owner as usize, t.slots[3].price, t.slots[3].paid), (b, 1500, 1000));
    assert_eq!(t.reprice(now, &ann, 3, 100), Err(Refused::NotYours));
}

#[test]
fn nobody_acts_after_trading_closed() {
    let mut dice = Dice(11);
    let mut t = table(true, &mut dice);
    let now = push(&mut t, &mut dice);
    let key = [1; 32];
    t.join(&key).unwrap();
    assert_eq!(t.close(now), Err(Refused::TooEarly));
    assert_eq!(t.drop_coin(now + 1, &key, 5000), Err(Refused::Closed));
    t.close(now + 1).unwrap();
    assert_eq!(t.buy(now, &key, 0, 100, 100), Err(Refused::Closed));
    assert_eq!(t.tick(now + 1), Err(Refused::TooEarly));
}

#[test]
fn an_owner_who_cannot_pay_rent_loses_the_slot() {
    let mut dice = Dice(13);
    let mut t = table(false, &mut dice);
    let now = push(&mut t, &mut dice);
    let key = [1; 32];
    t.sit(&key, 2000).unwrap();
    t.buy(now, &key, 0, 100, 1_000_000).unwrap();
    push(&mut t, &mut dice);
    assert_eq!(t.slots[0].owner, NOBODY);
}

#[test]
fn a_price_nobody_pays_costs_its_rent_even_if_it_is_lowered_in_time() {
    let mut dice = Dice(29);
    let mut t = table(false, &mut dice);
    let now = push(&mut t, &mut dice);
    let key = [1; 32];
    t.sit(&key, 2000).unwrap();
    t.buy(now, &key, 0, 100, 10_000).unwrap();
    t.reprice(now, &key, 0, 100).unwrap();
    assert_eq!(t.seats[t.seat_of(&key).unwrap()].cents, 1900 - 9900 * 4 / 100);
    t.reprice(now, &key, 0, 1_000_000).unwrap();
    assert_eq!(t.reprice(now, &key, 0, 100), Err(Refused::TooPoor));
    assert_eq!(t.held(), t.issued);
}

#[test]
fn an_empty_seat_at_a_cash_table_goes_to_the_next_player() {
    let mut dice = Dice(31);
    let mut t = table(false, &mut dice);
    let keys: Vec<[u8; 32]> = (0..t.seats.len()).map(|_| dice.bytes()).collect();
    for key in &keys { t.sit(key, COIN).unwrap() }
    let now = push(&mut t, &mut dice);
    assert_eq!(t.sit(&[1; 32], COIN), Err(Refused::TableFull));
    t.drop_coin(now, &keys[5], 5000).unwrap();
    t.sit(&[1; 32], COIN).unwrap();
    assert_eq!((t.seat_of(&keys[5]), t.seat_of(&[1; 32])), (None, Some(5)));
    assert_eq!(t.held(), t.issued);
}

#[test]
fn what_an_absent_player_left_behind_goes_back_into_the_game() {
    let mut dice = Dice(23);
    for practice in [true, false] {
        let mut t = table(practice, &mut dice);
        let key = [1; 32];
        if practice { t.join(&key).unwrap(); } else { t.sit(&key, 2000).unwrap() }
        for _ in 0..200 { push(&mut t, &mut dice); }
        assert_eq!(t.seat_of(&key).is_none(), practice, "money that somebody paid in stays theirs");
    }
}

#[test]
fn a_cash_table_pays_out_only_what_came_in() {
    let mut dice = Dice(17);
    let mut t = table(false, &mut dice);
    let seeded = t.issued;
    let keys = [[1; 32], [2; 32], [3; 32]];
    assert_eq!(t.join(&keys[0]), Err(Refused::CashTable));
    for key in &keys { t.sit(key, 5000).unwrap() }
    for _ in 0..200 {
        let now = push(&mut t, &mut dice);
        for key in &keys {
            let _ = t.buy(now, key, dice.roll(8) as u8, 1000, 100 + dice.roll(900));
            let _ = t.drop_coin(now, key, dice.roll(10240) as u16);
        }
    }
    let home: u64 = keys.iter().map(|k| t.leave(k).unwrap() as u64).sum();
    assert_eq!(home + t.issued, seeded + 15000);
    assert_eq!(t.held(), t.issued);
}

#[test]
fn the_same_draw_gives_the_same_push() {
    let mut dice = Dice(19);
    let mut a = table(true, &mut dice);
    let mut b = a;
    push(&mut a, &mut Dice(5));
    push(&mut b, &mut Dice(5));
    assert!(bytemuck::bytes_of(&a) == bytemuck::bytes_of(&b));
}
