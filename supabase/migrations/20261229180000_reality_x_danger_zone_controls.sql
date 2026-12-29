create table if not exists public.app_control (
  id boolean primary key default true check (id = true),
  is_shutdown boolean not null default false,
  shutdown_message text not null default 'Server has been shut down.',
  broadcast_id uuid,
  broadcast_message text not null default '',
  broadcast_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.app_control (id,is_shutdown,shutdown_message)
values (true,false,'Server has been shut down.')
on conflict (id) do nothing;
alter table public.app_control enable row level security;
revoke all on table public.app_control from anon, authenticated;
grant all on table public.app_control to service_role;
