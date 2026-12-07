-- ShiftMatch: run this whole file once in the Supabase SQL Editor (New query -> paste -> Run).
-- It is safe to run again. Only the server uses these tables (with the secret key), so
-- row-level security is on with no policies: the public publishable key cannot read or write them.

-- A/B test events from the home page.
create table if not exists public.ab_events (
  id bigint generated always as identity primary key,
  experiment text not null,
  variant text not null check (variant in ('A', 'B')),
  event text not null check (event in ('view', 'click')),
  visitor_id text not null check (length(visitor_id) between 8 and 64),
  created_at timestamptz not null default now()
);

create index if not exists ab_events_experiment_idx
  on public.ab_events (experiment, id);

alter table public.ab_events enable row level security;

-- Saved app data: demo accounts and timesheets (key 'workforce') and the data the pages
-- share between devices, such as posted jobs and availability (keys starting 'browser:').
create table if not exists public.app_state (
  key text primary key,
  value jsonb,
  updated_at timestamptz not null default now()
);

alter table public.app_state enable row level security;

-- Newer Supabase projects don't give API roles access to tables created in SQL.
-- The server connects with the secret key (role service_role), so grant it access.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.ab_events, public.app_state to service_role;
grant usage, select on all sequences in schema public to service_role;
