create table if not exists public.employee_directory (
  employee_id text primary key,
  company_id text not null,
  company_name text not null,
  employee_name text not null,
  email text not null check (length(btrim(email)) between 3 and 254),
  created_at timestamptz not null default now()
);

create unique index if not exists employee_directory_email_lower_unique
  on public.employee_directory (lower(email));

create table if not exists public.employee_accounts (
  employee_id text primary key,
  company_id text not null,
  company_name text not null,
  employee_name text,
  auth_user_id uuid not null unique references auth.users (id) on delete cascade,
  email text not null unique,
  must_change_password boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.employee_accounts
  add column if not exists employee_name text;

create table if not exists public.time_entries (
  id uuid primary key default gen_random_uuid(),
  company_id text not null,
  employee_id text not null references public.employee_accounts (employee_id),
  employee_name text not null,
  clock_in timestamptz not null,
  clock_out timestamptz,
  current_break_started_at timestamptz,
  breaks jsonb not null default '[]'::jsonb check (jsonb_typeof(breaks) = 'array'),
  status text not null check (status in ('active', 'on_break', 'pending', 'approved', 'rejected')),
  submitted_at timestamptz,
  manager_note text,
  reviewed_by uuid references auth.users (id),
  reviewed_at timestamptz,
  previous_revisions jsonb not null default '[]'::jsonb
    check (jsonb_typeof(previous_revisions) = 'array'),
  created_at timestamptz not null default now(),
  check (
    (status in ('active', 'on_break') and clock_out is null)
    or (status in ('pending', 'approved', 'rejected') and clock_out is not null)
  ),
  check (
    (status = 'on_break' and current_break_started_at is not null)
    or (status <> 'on_break' and current_break_started_at is null)
  )
);

create unique index if not exists time_entries_one_active_shift_per_employee
  on public.time_entries (employee_id)
  where status in ('active', 'on_break');

create index if not exists time_entries_company_status_clock_in
  on public.time_entries (company_id, status, clock_in desc);

alter table public.employee_directory enable row level security;
alter table public.employee_accounts enable row level security;
alter table public.time_entries enable row level security;

revoke all on public.employee_directory, public.employee_accounts, public.time_entries
  from anon, authenticated;
grant all on public.employee_directory, public.employee_accounts, public.time_entries
  to service_role;
