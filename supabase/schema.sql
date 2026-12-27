CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS public.users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name varchar(24) NOT NULL,
 email text NOT NULL UNIQUE,
 password_hash text NOT NULL,
 role text NOT NULL DEFAULT 'player' CHECK (role IN ('player','admin','owner')),
 banned boolean NOT NULL DEFAULT false,
 ban_reason text NOT NULL DEFAULT '',
 banned_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS users_email_lower_idx ON public.users (lower(email));
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
-- No public policies: the private game server alone accesses this table.
