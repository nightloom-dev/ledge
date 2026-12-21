//! Real money: SOL goes in, is played with in the rollup and comes out again.

mod world;

use anchor_lang::prelude::Pubkey;
use ephemeral_rollups_sdk::consts::{MAGIC_CONTEXT_ID, MAGIC_PROGRAM_ID};
use ledge::{accounts, instruction, ID, LAMPORTS_PER_CENT};
use ledge_game::COIN;
use magicsvm::TransactionTarget::{Base, Ephemeral};
use solana_keypair::Keypair;
use solana_signer::Signer;
use world::{address, delegation_of, pda, pubkey, World, SYSTEM};

const SOL: u64 = 1_000_000_000;

/// Somebody at a cash table: a wallet with SOL and the key that plays, which has none.
struct Guest {
    wallet: Keypair,
    key: Keypair,
    purse: Pubkey,
}

impl Guest {
    /// Pays in and sits down: the wallet signs only what happens on Solana.
    fn new(world: &mut World, coins: u32) -> Self {
        let guest = Self::with(world, Keypair::new());
        let (wallet, player, table, purse) = (pubkey(&guest.wallet), pubkey(&guest.key), world.table, guest.purse);
        let deposit = accounts::Deposit { wallet, player, table, purse, vault: world.vault(), system_program: SYSTEM };
        world.send(Base, &[&guest.wallet, &guest.key], deposit, instruction::Deposit { coins }).unwrap();
        let [buffer_purse, delegation_record_purse, delegation_metadata_purse] = delegation_of(&purse);
        let delegate = accounts::DelegatePurse {
            wallet,
            player,
            table,
            buffer_purse,
            delegation_record_purse,
            delegation_metadata_purse,
            purse,
            owner_program: ID,
            delegation_program: ephemeral_rollups_sdk::id(),
            system_program: SYSTEM,
        };
        world.send(Base, &[&guest.wallet, &guest.key], delegate, instruction::DelegatePurse {}).unwrap();
        world.send(Ephemeral, &[&guest.key], accounts::Sit { player, table, purse }, instruction::Sit {}).unwrap();
        guest
    }

    fn with(world: &mut World, key: Keypair) -> Self {
        let wallet = Keypair::new();
        world.svm.airdrop(&wallet.pubkey(), SOL).unwrap();
        let purse = pda(&[b"purse", world.table.as_ref(), pubkey(&key).as_ref()], &ID);
        Self { wallet, key, purse }
    }

    fn balance(&self, world: &World) -> u64 {
        world.svm.get_balance(&self.wallet.pubkey()).unwrap()
    }
}

fn stand(world: &mut World, asker: &Keypair, purse: Pubkey) -> Result<u64, String> {
    let (magic_program, magic_context) = (MAGIC_PROGRAM_ID, MAGIC_CONTEXT_ID);
    let stand = accounts::Stand { asker: pubkey(asker), table: world.table, purse, magic_program, magic_context };
    world.send(Ephemeral, &[asker], stand, instruction::Stand {})
}

fn withdraw(world: &mut World, asker: &Keypair, wallet: Pubkey, purse: Pubkey) -> Result<u64, String> {
    let withdraw = accounts::Withdraw { wallet, table: world.table, purse, vault: world.vault(), system_program: SYSTEM };
    world.send(Base, &[asker], withdraw, instruction::Withdraw {})
}

#[test]
fn sol_goes_in_and_comes_out() {
    let mut world = World::new(true);
    let vault = address(world.vault());
    let seeded = world.svm.get_balance(&vault).unwrap();
    assert_eq!(seeded, world.table().issued * LAMPORTS_PER_CENT, "every coin on the new table is paid for");

    let guests = [Guest::new(&mut world, 50), Guest::new(&mut world, 50)];
    assert_eq!(world.svm.get_balance(&vault).unwrap(), seeded + SOL / 10);
    assert!(world.plays(&guests[0].key, instruction::Join {}).is_err(), "no free coins here");

    world.push(&guests[0].key);
    for slot in 0..4 {
        world.plays(&guests[0].key, instruction::Buy { slot, max: COIN, ask: 3 * COIN }).unwrap();
    }
    world.plays(&guests[1].key, instruction::Buy { slot: 2, max: 3 * COIN, ask: 5 * COIN }).unwrap();
    world.push(&guests[1].key);

    // One leaves with the key that played, the other lost it and leaves with the wallet.
    for (guest, asker) in [(&guests[0], &guests[0].key), (&guests[1], &guests[1].wallet)] {
        let table = world.table();
        let cents = table.seats[table.seat_of(&guest.key.pubkey().to_bytes()).unwrap()].cents as u64;
        let before = guest.balance(&world);
        stand(&mut world, asker, guest.purse).unwrap();
        let host = world.host.insecure_clone();
        withdraw(&mut world, &host, pubkey(&guest.wallet), guest.purse).unwrap();
        let rent = guest.balance(&world) - before - cents * LAMPORTS_PER_CENT;
        assert!(rent < SOL / 300, "beside {cents} hundredths only the rent of the purse, not {rent}");
        assert!(withdraw(&mut world, &host, pubkey(&guest.wallet), guest.purse).is_err(), "a purse pays once");
    }
    let table = world.table();
    assert_eq!(table.held(), table.issued);
    assert_eq!(world.svm.get_balance(&vault).unwrap(), table.issued * LAMPORTS_PER_CENT, "the vault covers the table");
}

#[test]
fn nobody_empties_the_purse_of_another() {
    let mut world = World::new(true);
    let guest = Guest::new(&mut world, 50);
    let thief = Guest::with(&mut world, Keypair::new());
    assert!(stand(&mut world, &thief.wallet, guest.purse).unwrap_err().contains("Custom(6008)"), "only the player and the wallet");
    assert!(withdraw(&mut world, &thief.wallet, pubkey(&guest.wallet), guest.purse).is_err(), "still at the table");
    stand(&mut world, &guest.key, guest.purse).unwrap();
    assert!(withdraw(&mut world, &thief.wallet, pubkey(&thief.wallet), guest.purse).is_err(), "not to another wallet");
    let before = guest.balance(&world);
    withdraw(&mut world, &thief.wallet, pubkey(&guest.wallet), guest.purse).unwrap();
    assert!(guest.balance(&world) >= before + SOL / 20);
}
