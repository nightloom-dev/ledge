//! Whole rounds against a simulated Solana + MagicBlock rollup + random oracle.

mod world;

use anchor_lang::ToAccountMetas;
use ledge::{accounts, instruction, ID};
use ledge_game::{Phase, Table, COIN, PUSH_STEPS};
use magicsvm::TransactionTarget;
use solana_keypair::Keypair;
use solana_signer::Signer;
use world::{address, pubkey, World, OPEN_SLOTS};

/// Plays the first push of a fresh table, then gives `player` a seat, two coins on the shelf and slot 4 for sale at 6 coins. Returns what the slot cost.
fn trade(world: &mut World, player: &Keypair) -> u32 {
    world.push(player);
    world.plays(player, instruction::Join {}).unwrap();
    world.plays(player, instruction::DropCoin { x: 5120 }).unwrap();
    world.plays(player, instruction::DropCoin { x: 6000 }).unwrap();
    world.plays(player, instruction::Buy { slot: 4, max: 18 * COIN, ask: 6 * COIN }).unwrap();
    world.table().slots[4].paid
}

#[test]
fn a_player_without_sol_trades_and_the_browser_gets_the_same_push() {
    let mut world = World::new(false);
    let player = Keypair::new();
    let paid = trade(&mut world, &player);
    let before = world.table();
    let seat = before.seat_of(&player.pubkey().to_bytes()).unwrap();
    assert_eq!(before.seats[seat].cents, 18 * COIN - paid);
    assert_eq!((before.slots[4].owner as usize, before.slots[4].price), (seat, 6 * COIN));

    world.close(&player).unwrap();
    assert_eq!(world.table().phase(), Phase::Open, "closing too early changes nothing");
    let (mut replay, most) = world.push(&player);
    println!("compute units of the heaviest call (two steps): {most}");
    for _ in 0..PUSH_STEPS {
        replay.tick(replay.deadline).unwrap();
    }
    let after = world.table();
    assert_eq!(after.phase(), Phase::Open);
    assert_eq!(after.round, 2);
    assert_eq!(bytemuck::bytes_of(&after.shelf), bytemuck::bytes_of(&replay.shelf));
    assert_eq!(after.won, replay.won);
    assert_eq!(after.held(), after.issued);
    assert!(most < 700_000, "{most}");
}

#[test]
fn nobody_moves_the_table_for_others() {
    let mut world = World::new(false);
    let (player, thief) = (Keypair::new(), Keypair::new());
    trade(&mut world, &player);
    world.plays(&thief, instruction::Join {}).unwrap();
    assert!(world.plays(&thief, instruction::Reprice { slot: 4, ask: COIN }).unwrap_err().contains("Custom(6008)"));
    let theirs = accounts::Play { player: pubkey(&player), table: world.table };
    let mut metas = theirs.to_account_metas(None);
    metas[0].is_signer = false;
    assert!(world.send(TransactionTarget::Ephemeral, &[&thief], metas, instruction::Reprice { slot: 4, ask: COIN }).is_err());

    world.wait(OPEN_SLOTS as u64);
    assert!(world.plays(&player, instruction::DropCoin { x: 5120 }).unwrap_err().contains("Custom(6000)"), "too late");
    world.close(&thief).unwrap();
    let fake = accounts::Land { vrf_program_identity: pubkey(&thief), table: world.table };
    let answer = instruction::Land { randomness: [7; 32], round: 1 };
    assert!(world.send(TransactionTarget::Ephemeral, &[&thief], fake, answer).is_err(), "only the oracle draws");
}

#[test]
fn the_host_can_bring_the_table_home() {
    let mut world = World::new(false);
    let player = Keypair::new();
    let paid = trade(&mut world, &player);
    let settle = |by: &Keypair, table| accounts::Settle {
        payer: pubkey(by),
        table,
        magic_context: ephemeral_rollups_sdk::consts::MAGIC_CONTEXT_ID,
        magic_program: ephemeral_rollups_sdk::consts::MAGIC_PROGRAM_ID,
    };
    let table = world.table;
    assert!(world.send(TransactionTarget::Ephemeral, &[&player], settle(&player, table), instruction::BringHome {}).is_err());
    let host = world.host.insecure_clone();
    world.send(TransactionTarget::Ephemeral, &[&host], settle(&host, table), instruction::BringHome {}).unwrap();
    let home = world.svm.get_account_for(TransactionTarget::Base, &address(table)).unwrap();
    assert_eq!(home.owner, address(ID));
    let saved: Table = bytemuck::pod_read_unaligned(&home.data[8..8 + size_of::<Table>()]);
    let seat = saved.seat_of(&player.pubkey().to_bytes()).unwrap();
    assert_eq!((saved.seats[seat].cents, saved.slots[4].owner as usize), (18 * COIN - paid, seat));
}
