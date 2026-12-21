use anchor_lang::prelude::*;
use ledge_game::Refused;

/// Why a move was turned down. Same order as `Refused`: clients read the number.
#[error_code]
pub enum Refusal {
    #[msg("Trading is closed until the pusher stops")]
    Closed,
    #[msg("All seats are taken")]
    TableFull,
    #[msg("Take a seat first")]
    NoSeat,
    #[msg("There is no such slot")]
    NoSuchSlot,
    #[msg("Not enough coins")]
    TooPoor,
    #[msg("The price went up")]
    TooExpensive,
    #[msg("This price is not allowed")]
    BadPrice,
    #[msg("This slot is already yours")]
    AlreadyYours,
    #[msg("This slot is not yours")]
    NotYours,
    #[msg("No more coins fit in this round")]
    ShelfFull,
    #[msg("Too early")]
    TooEarly,
    #[msg("This table only takes deposits")]
    CashTable,
    #[msg("This table only has free coins")]
    PracticeTable,
    #[msg("The money does not add up")]
    Broken,
}

impl From<Refused> for Refusal {
    fn from(refused: Refused) -> Self {
        match refused {
            Refused::Closed => Self::Closed,
            Refused::TableFull => Self::TableFull,
            Refused::NoSeat => Self::NoSeat,
            Refused::NoSuchSlot => Self::NoSuchSlot,
            Refused::TooPoor => Self::TooPoor,
            Refused::TooExpensive => Self::TooExpensive,
            Refused::BadPrice => Self::BadPrice,
            Refused::AlreadyYours => Self::AlreadyYours,
            Refused::NotYours => Self::NotYours,
            Refused::ShelfFull => Self::ShelfFull,
            Refused::TooEarly => Self::TooEarly,
            Refused::CashTable => Self::CashTable,
            Refused::PracticeTable => Self::PracticeTable,
            Refused::Broken => Self::Broken,
        }
    }
}
