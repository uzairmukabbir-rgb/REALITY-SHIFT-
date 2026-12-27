create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  receiver_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint friend_requests_not_self check (sender_id <> receiver_id),
);
create unique index if not exists friend_requests_one_pending_pair_idx on public.friend_requests(sender_id,receiver_id) where status='pending';
create index if not exists friend_requests_receiver_status_idx on public.friend_requests(receiver_id,status,created_at desc);
create table if not exists public.friendships (
  user_a uuid not null references auth.users(id) on delete cascade,
  user_b uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_a,user_b),
  constraint friendships_sorted_pair check (user_a < user_b)
);
create index if not exists friendships_user_b_idx on public.friendships(user_b);
create table if not exists public.game_invites (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  room_id text not null check (length(room_id) between 3 and 12),
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint game_invites_not_self check (sender_id <> recipient_id)
);
create index if not exists game_invites_recipient_status_idx on public.game_invites(recipient_id,status,created_at desc);
alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
alter table public.game_invites enable row level security;
-- All reads and writes go through the authenticated friend-control Edge Function.
-- No direct client policies are granted.
