-- Price the clinic charged the patient per unit when a medicine is handed over (can be below MRP after a discount).
-- Hand-over also books the sale as income in the ledger.
alter table medicine_requests add column if not exists sold_price double precision check (sold_price is null or sold_price >= 0);
