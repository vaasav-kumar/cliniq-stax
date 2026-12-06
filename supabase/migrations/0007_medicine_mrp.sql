-- MRP (printed maximum retail price) next to the purchase price.
-- medicine_purchases.mrp is the MRP printed on that purchase. medicines.mrp is the latest MRP seen for the medicine.
-- Both are optional. unit_cost stays the price the clinic paid, and drives the expense.

alter table medicine_purchases add column if not exists mrp double precision check (mrp is null or mrp >= 0);
alter table medicines add column if not exists mrp double precision check (mrp is null or mrp >= 0);
