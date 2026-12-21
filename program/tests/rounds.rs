//! Whole rounds against a simulated Solana + MagicBlock rollup + random oracle.

use anchor_lang::{prelude::Pubkey, InstructionData, ToAccountMetas};
use ephemeral_rollups_sdk::vrf::consts::DEFAULT_EPHEMERAL_QUEUE;
use ledge::{accounts, instruction, ID};
use ledge_game::{Phase, Table, COIN, PUSH_STEPS};
use magicsvm::{MagicSVM, TransactionTarget};
use solana_address::Address;
use solana_instruction::{AccountMeta, Instruction};
use solana_keypair::Keypair;
use solana_message::Message;
use solana_signer::Signer;
use solana_transaction::Transaction;

const SO: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../target/deploy/ledge.so");
const OPEN_SLOTS: u16 = 50;

fn address(key: Pubkey) -> Address {
    Address::new_from_array(key.to_bytes())
}

fn pubkey(key: &Keypair) -> Pubkey {
    Pubkey::new_from_array(key.pubkey().to_bytes())
}

struct World {
    svm: MagicSVM,
    host: Keypair,
    table: Pubkey,
}

impl World {
    fn new() -> Self {
        let mut svm = MagicSVM::new();
        svm.add_program_from_file(address(ID), SO).expect("build the program first: scripts/check");
        let host = Keypair::new();
        svm.airdrop(&host.pubkey(), 10_000_000_000).unwrap();
        let table = Pubkey::find_program_address(&[b"table", &1u64.to_le_bytes()], &ID).0;
        let mut world = Self { svm, host, table };
        world.open();
        world
    }

    fn open(&mut self) {
        let payer = pubkey(&self.host);
        let system_program = anchor_lang::system_program::ID;
        let open = accounts::OpenTable { payer, table: self.table, system_program };
        self.host_sends(open, instruction::OpenTable { id: 1, open_slots: OPEN_SLOTS, step_slots: 1, hopper: 200 }).unwrap();
        let dlp = ephemeral_rollups_sdk::id();
        let pda = |seed: &[u8], program: &Pubkey| Pubkey::find_program_address(&[seed, self.table.as_ref()], program).0;
        let delegate = accounts::DelegateTable {
            payer,
            buffer_table: pda(b"buffer", &ID),
            delegation_record_table: pda(b"delegation", &dlp),
            delegation_metadata_table: pda(b"delegation-metadata", &dlp),
            table: self.table,
            owner_program: ID,
            delegation_program: dlp,
            system_program,
        };
        self.host_sends(delegate, instruction::DelegateTable { id: 1 }).unwrap();
    }

    fn host_sends(&mut self, accounts: impl ToAccountMetas, data: impl InstructionData) -> Result<u64, String> {
        let host = self.host.insecure_clone();
        self.send(TransactionTarget::Base, &host, accounts, data)
    }

    /// Sends one instruction and returns the compute units it took.
    fn send(&mut self, to: TransactionTarget, signer: &Keypair, accounts: impl ToAccountMetas, data: impl InstructionData) -> Result<u64, String> {
        let metas = accounts.to_account_metas(None).into_iter().map(|m| AccountMeta { pubkey: address(m.pubkey), is_signer: m.is_signer, is_writable: m.is_writable }).collect();
        let budget = Instruction::new_with_bytes(
            Address::from_str_const("ComputeBudget111111111111111111111111111111"),
            &[&[2u8][..], &1_400_000u32.to_le_bytes()].concat(),
            vec![],
        );
        self.svm.expire_blockhash_for(to);
        let message = Message::new(&[budget, Instruction::new_with_bytes(address(ID), &data.data(), metas)], Some(&signer.pubkey()));
        let tx = Transaction::new(&[signer], message, self.svm.latest_blockhash_for(to));
        self.svm.send_transaction_to(to, tx).map(|m| m.compute_units_consumed).map_err(|e| format!("{:?} {:?}", e.err, e.meta.logs))
    }

    fn plays(&mut self, player: &Keypair, data: impl InstructionData) -> Result<u64, String> {
        self.send(TransactionTarget::Ephemeral, player, accounts::Play { player: pubkey(player), table: self.table }, data)
    }

    fn close(&mut self, by: &Keypair) -> Result<u64, String> {
        let close = accounts::Close {
            payer: pubkey(by),
            table: self.table,
            oracle_queue: DEFAULT_EPHEMERAL_QUEUE,
            program_identity: ephemeral_rollups_sdk::vrf::consts::program_identity_pubkey(&ID),
            vrf_program: ephemeral_rollups_sdk::vrf::consts::VRF_PROGRAM_ID,
            slot_hashes: anchor_lang::pubkey!("SysvarS1otHashes111111111111111111111111111"),
            system_program: anchor_lang::system_program::ID,
        };
        self.send(TransactionTarget::Ephemeral, by, close, instruction::Close {})
    }

    fn tick(&mut self, by: &Keypair) -> Result<u64, String> {
        self.send(TransactionTarget::Ephemeral, by, accounts::Tick { table: self.table }, instruction::Tick {})
    }

    /// Closes trading, takes the draw and pushes to the end. Returns the table as it was right after the draw and the
    /// compute units of the heaviest call (two steps).
    fn push(&mut self, by: &Keypair) -> (Table, u64) {
        self.wait(OPEN_SLOTS as u64);
        self.close(by).unwrap();
        assert_eq!(self.table().phase(), Phase::Drawing);
        self.wait(2);
        let drawn = self.table();
        assert_eq!(drawn.phase(), Phase::Pushing, "the oracle answered");
        let mut most = 0;
        for _ in 0..PUSH_STEPS {
            self.wait(1);
            most = most.max(self.tick(by).unwrap());
        }
        (drawn, most)
    }

    fn table(&self) -> Table {
        let account = self.svm.get_account_for(TransactionTarget::Ephemeral, &address(self.table)).unwrap();
        bytemuck::pod_read_unaligned(&account.data[8..8 + size_of::<Table>()])
    }

    fn wait(&mut self, slots: u64) {
        let slot = self.svm.ephemeral().get_sysvar::<solana_clock::Clock>().slot;
        self.svm.warp_to_slot(slot + slots);
    }
}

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
    let mut world = World::new();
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
    let mut world = World::new();
    let (player, thief) = (Keypair::new(), Keypair::new());
    trade(&mut world, &player);
    world.plays(&thief, instruction::Join {}).unwrap();
    assert!(world.plays(&thief, instruction::Reprice { slot: 4, ask: COIN }).unwrap_err().contains("Custom(6008)"));
    let theirs = accounts::Play { player: pubkey(&player), table: world.table };
    let mut metas = theirs.to_account_metas(None);
    metas[0].is_signer = false;
    assert!(world.send(TransactionTarget::Ephemeral, &thief, metas, instruction::Reprice { slot: 4, ask: COIN }).is_err());

    world.wait(OPEN_SLOTS as u64);
    assert!(world.plays(&player, instruction::DropCoin { x: 5120 }).unwrap_err().contains("Custom(6000)"), "too late");
    world.close(&thief).unwrap();
    let fake = accounts::Land { vrf_program_identity: pubkey(&thief), table: world.table };
    let answer = instruction::Land { randomness: [7; 32], round: 1 };
    assert!(world.send(TransactionTarget::Ephemeral, &thief, fake, answer).is_err(), "only the oracle draws");
}

#[test]
fn the_host_can_bring_the_table_home() {
    let mut world = World::new();
    let player = Keypair::new();
    let paid = trade(&mut world, &player);
    let settle = |by: &Keypair, table| accounts::Settle {
        payer: pubkey(by),
        table,
        magic_context: ephemeral_rollups_sdk::consts::MAGIC_CONTEXT_ID,
        magic_program: ephemeral_rollups_sdk::consts::MAGIC_PROGRAM_ID,
    };
    let table = world.table;
    assert!(world.send(TransactionTarget::Ephemeral, &player, settle(&player, table), instruction::BringHome {}).is_err());
    let host = world.host.insecure_clone();
    world.send(TransactionTarget::Ephemeral, &host, settle(&host, table), instruction::BringHome {}).unwrap();
    let home = world.svm.get_account_for(TransactionTarget::Base, &address(table)).unwrap();
    assert_eq!(home.owner, address(ID));
    let saved: Table = bytemuck::pod_read_unaligned(&home.data[8..8 + size_of::<Table>()]);
    let seat = saved.seat_of(&player.pubkey().to_bytes()).unwrap();
    assert_eq!((saved.seats[seat].cents, saved.slots[4].owner as usize), (18 * COIN - paid, seat));
}
