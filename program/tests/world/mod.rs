//! A simulated Solana + MagicBlock rollup + random oracle with one Ledge table.

use anchor_lang::{prelude::Pubkey, InstructionData, ToAccountMetas};
use ephemeral_rollups_sdk::vrf::consts::DEFAULT_EPHEMERAL_QUEUE;
use ledge::{accounts, instruction, ID};
use ledge_game::{Phase, Table, PUSH_STEPS};
use magicsvm::{MagicSVM, TransactionTarget};
use solana_address::Address;
use solana_instruction::{AccountMeta, Instruction};
use solana_keypair::Keypair;
use solana_message::Message;
use solana_signer::Signer;
use solana_transaction::Transaction;

const SO: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../target/deploy/ledge.so");
pub const OPEN_SLOTS: u16 = 50;
pub const SYSTEM: Pubkey = anchor_lang::system_program::ID;

pub fn address(key: Pubkey) -> Address {
    Address::new_from_array(key.to_bytes())
}

pub fn pubkey(key: &Keypair) -> Pubkey {
    Pubkey::new_from_array(key.pubkey().to_bytes())
}

pub fn pda(seeds: &[&[u8]], program: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(seeds, program).0
}

/// Buffer, record and metadata: what the delegation program keeps for an account.
pub fn delegation_of(account: &Pubkey) -> [Pubkey; 3] {
    let dlp = ephemeral_rollups_sdk::id();
    [
        pda(&[b"buffer", account.as_ref()], &ID),
        pda(&[b"delegation", account.as_ref()], &dlp),
        pda(&[b"delegation-metadata", account.as_ref()], &dlp),
    ]
}

pub struct World {
    pub svm: MagicSVM,
    pub host: Keypair,
    pub table: Pubkey,
}

impl World {
    pub fn new(cash: bool) -> Self {
        let mut svm = MagicSVM::new();
        svm.add_program_from_file(address(ID), SO).expect("build the program first: scripts/check");
        let host = Keypair::new();
        svm.airdrop(&host.pubkey(), 10_000_000_000).unwrap();
        let table = pda(&[b"table", &1u64.to_le_bytes()], &ID);
        let mut world = Self { svm, host, table };
        let payer = pubkey(&world.host);
        let open = accounts::OpenTable { payer, table, system_program: SYSTEM };
        let (open_slots, step_slots, hopper) = (OPEN_SLOTS, 1, 200);
        if cash {
            let open = accounts::OpenCashTable { open, vault: world.vault() };
            world.host_sends(open, instruction::OpenCashTable { id: 1, open_slots, step_slots, hopper }).unwrap();
        } else {
            world.host_sends(open, instruction::OpenTable { id: 1, open_slots, step_slots, hopper }).unwrap();
        }
        let [buffer_table, delegation_record_table, delegation_metadata_table] = delegation_of(&table);
        let delegate = accounts::DelegateTable {
            payer,
            buffer_table,
            delegation_record_table,
            delegation_metadata_table,
            table,
            owner_program: ID,
            delegation_program: ephemeral_rollups_sdk::id(),
            system_program: SYSTEM,
        };
        world.host_sends(delegate, instruction::DelegateTable { id: 1 }).unwrap();
        world
    }

    /// Where the SOL of a cash table lies.
    pub fn vault(&self) -> Pubkey {
        pda(&[b"vault", self.table.as_ref()], &ID)
    }

    pub fn host_sends(&mut self, accounts: impl ToAccountMetas, data: impl InstructionData) -> Result<u64, String> {
        let host = self.host.insecure_clone();
        self.send(TransactionTarget::Base, &[&host], accounts, data)
    }

    /// Sends one instruction and returns the compute units it took.
    pub fn send(&mut self, to: TransactionTarget, signers: &[&Keypair], accounts: impl ToAccountMetas, data: impl InstructionData) -> Result<u64, String> {
        let metas = accounts.to_account_metas(None).into_iter().map(|m| AccountMeta { pubkey: address(m.pubkey), is_signer: m.is_signer, is_writable: m.is_writable }).collect();
        let budget = Instruction::new_with_bytes(
            Address::from_str_const("ComputeBudget111111111111111111111111111111"),
            &[&[2u8][..], &1_400_000u32.to_le_bytes()].concat(),
            vec![],
        );
        self.svm.expire_blockhash_for(to);
        let message = Message::new(&[budget, Instruction::new_with_bytes(address(ID), &data.data(), metas)], Some(&signers[0].pubkey()));
        let tx = Transaction::new(signers, message, self.svm.latest_blockhash_for(to));
        self.svm.send_transaction_to(to, tx).map(|m| m.compute_units_consumed).map_err(|e| format!("{:?} {:?}", e.err, e.meta.logs))
    }

    pub fn plays(&mut self, player: &Keypair, data: impl InstructionData) -> Result<u64, String> {
        self.send(TransactionTarget::Ephemeral, &[player], accounts::Play { player: pubkey(player), table: self.table }, data)
    }

    pub fn close(&mut self, by: &Keypair) -> Result<u64, String> {
        let close = accounts::Close {
            payer: pubkey(by),
            table: self.table,
            oracle_queue: DEFAULT_EPHEMERAL_QUEUE,
            program_identity: ephemeral_rollups_sdk::vrf::consts::program_identity_pubkey(&ID),
            vrf_program: ephemeral_rollups_sdk::vrf::consts::VRF_PROGRAM_ID,
            slot_hashes: anchor_lang::pubkey!("SysvarS1otHashes111111111111111111111111111"),
            system_program: SYSTEM,
        };
        self.send(TransactionTarget::Ephemeral, &[by], close, instruction::Close {})
    }

    pub fn tick(&mut self, by: &Keypair) -> Result<u64, String> {
        self.send(TransactionTarget::Ephemeral, &[by], accounts::Tick { table: self.table }, instruction::Tick {})
    }

    /// Closes trading, takes the draw and pushes to the end. Returns the table as it was right after the draw and the
    /// compute units of the heaviest call (two steps).
    pub fn push(&mut self, by: &Keypair) -> (Table, u64) {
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

    pub fn table(&self) -> Table {
        let account = self.svm.get_account_for(TransactionTarget::Ephemeral, &address(self.table)).unwrap();
        bytemuck::pod_read_unaligned(&account.data[8..8 + size_of::<Table>()])
    }

    pub fn wait(&mut self, slots: u64) {
        let slot = self.svm.ephemeral().get_sysvar::<solana_clock::Clock>().slot;
        self.svm.warp_to_slot(slot + slots);
    }
}
