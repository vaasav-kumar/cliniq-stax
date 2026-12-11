-- Medicines to buy in the next batch that are not in stock yet and have no patient request.
-- Added from the Disburse medicines dialog. Removed when the medicine is bought and recorded as a purchase.
create table if not exists next_batch_items (
  id bigint generated always as identity primary key,
  clinic_id bigint not null references clinics(id) on delete cascade,
  name text not null,
  quantity double precision not null check (quantity > 0),
  created_at timestamptz not null default now()
);
create index if not exists idx_next_batch_items_clinic on next_batch_items(clinic_id);
alter table next_batch_items enable row level security;
