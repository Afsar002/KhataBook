-- Query & keyset-sync performance indexes (idempotent, safe on existing data).

-- Keyset pull cursor indexes: RLS (user_id = auth.uid()) + ORDER BY updated_at ASC, id ASC
create index if not exists accounts_owner_updated_id_idx on accounts (user_id, updated_at, id);
create index if not exists categories_owner_updated_id_idx on categories (user_id, updated_at, id);
create index if not exists parties_owner_updated_id_idx on parties (user_id, updated_at, id);
create index if not exists transactions_owner_updated_id_idx on transactions (user_id, updated_at, id);
create index if not exists transfers_owner_updated_id_idx on transfers (user_id, updated_at, id);
create index if not exists party_transactions_owner_updated_id_idx on party_transactions (user_id, updated_at, id);
create index if not exists settings_owner_updated_id_idx on settings (user_id, updated_at, id);

-- Foreign-key & date-range query indexes
create index if not exists transactions_owner_account_date_idx on transactions (user_id, account_id, date);
create index if not exists transactions_category_id_idx on transactions (category_id);

create index if not exists transfers_owner_date_idx on transfers (user_id, date);
create index if not exists transfers_from_account_idx on transfers (from_account_id);
create index if not exists transfers_to_account_idx on transfers (to_account_id);

create index if not exists party_transactions_owner_party_date_idx on party_transactions (user_id, party_id, date);
create index if not exists party_transactions_owner_date_idx on party_transactions (user_id, date);

-- Type / lookup indexes
create index if not exists parties_owner_type_idx on parties (user_id, type);
create index if not exists categories_owner_type_idx on categories (user_id, type);
