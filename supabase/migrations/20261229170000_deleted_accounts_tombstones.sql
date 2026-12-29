create table if not exists public.deleted_accounts (
  email_fingerprint text primary key,
  deleted_at timestamptz not null default now()
);
alter table public.deleted_accounts enable row level security;
revoke all on table public.deleted_accounts from anon, authenticated;
grant all on table public.deleted_accounts to service_role;
