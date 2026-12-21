//! The game for a browser: one table in memory, read and written by JavaScript through `table_ptr`.

use crate::rules::Refused;
use crate::table::Table;
use bytemuck::Zeroable;
use core::cell::UnsafeCell;

struct Memory(UnsafeCell<(Table, [u8; 32])>);
// A browser runs this module on one thread.
unsafe impl Sync for Memory {}
static MEMORY: Memory = Memory(UnsafeCell::new((unsafe { core::mem::zeroed() }, [0; 32])));

fn memory() -> &'static mut (Table, [u8; 32]) {
    unsafe { &mut *MEMORY.0.get() }
}

/// 0 when done, otherwise 1 + the position of the reason in `Refused`.
fn code<T>(result: Result<T, Refused>) -> u32 {
    result.map_or_else(|r| r as u32 + 1, |_| 0)
}

#[no_mangle]
pub extern "C" fn table_ptr() -> *mut Table { &mut memory().0 }
#[no_mangle]
pub extern "C" fn table_len() -> usize { core::mem::size_of::<Table>() }
/// 32 bytes for a player key or a random draw, whichever the next call needs.
#[no_mangle]
pub extern "C" fn bytes_ptr() -> *mut u8 { memory().1.as_mut_ptr() }

#[no_mangle]
pub extern "C" fn set(open_slots: u32, step_slots: u32, hopper: u32) {
    let (table, seed) = memory();
    *table = Table::zeroed();
    table.set(true, open_slots as u16, step_slots as u16, seed, hopper);
}
#[no_mangle]
pub extern "C" fn join() -> u32 { let (t, key) = memory(); code(t.join(key)) }
#[no_mangle]
pub extern "C" fn drop_coin(now: u32, x: u32) -> u32 { let (t, key) = memory(); code(t.drop_coin(now as u64, key, x as u16)) }
#[no_mangle]
pub extern "C" fn buy(now: u32, slot: u32, max: u32, ask: u32) -> u32 { let (t, key) = memory(); code(t.buy(now as u64, key, slot as u8, max, ask)) }
#[no_mangle]
pub extern "C" fn reprice(now: u32, slot: u32, ask: u32) -> u32 { let (t, key) = memory(); code(t.reprice(now as u64, key, slot as u8, ask)) }
#[no_mangle]
pub extern "C" fn close(now: u32) -> u32 { code(memory().0.close(now as u64)) }
#[no_mangle]
pub extern "C" fn land(now: u32) -> u32 { let (t, draw) = memory(); code(t.land(now as u64, draw)) }
/// One step of the pusher, whatever the time is: for replaying a push.
#[no_mangle]
pub extern "C" fn tick() -> u32 { let t = &mut memory().0; code(t.tick(t.deadline)) }

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { core::arch::wasm32::unreachable() }
