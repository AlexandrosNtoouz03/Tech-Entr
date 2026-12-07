-- ShiftMatch A/B test: run this once in the Supabase SQL Editor.
-- Only the server writes and reads this table (with the secret key), so row-level
-- security is on with no policies: the public publishable key cannot read or write it.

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
