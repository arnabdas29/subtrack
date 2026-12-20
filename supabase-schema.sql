-- Run this entire script in Supabase Dashboard > SQL Editor.
-- It creates a private subscription table with one row owner per signed-in user.

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null check (char_length(trim(name)) > 0),
  amount numeric(12, 2) not null check (amount >= 0),
  cycle text not null check (cycle in ('monthly', 'yearly', 'weekly')),
  next_date date not null,
  category text not null default 'Other',
  notes text not null default '',
  active boolean not null default true,
  reminder_enabled boolean not null default true,
  reminder_days_before integer not null default 2 check (reminder_days_before between 0 and 30),
  created_at timestamptz not null default now()
);

-- These make the script safe to run against a subscriptions table created earlier.
alter table public.subscriptions add column if not exists reminder_enabled boolean not null default true;
alter table public.subscriptions add column if not exists reminder_days_before integer not null default 2;

alter table public.subscriptions enable row level security;

revoke all on table public.subscriptions from anon;
grant select, insert, update, delete on table public.subscriptions to authenticated;

drop policy if exists "Users can view their own subscriptions" on public.subscriptions;
create policy "Users can view their own subscriptions"
on public.subscriptions for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can add their own subscriptions" on public.subscriptions;
create policy "Users can add their own subscriptions"
on public.subscriptions for insert to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own subscriptions" on public.subscriptions;
create policy "Users can update their own subscriptions"
on public.subscriptions for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own subscriptions" on public.subscriptions;
create policy "Users can delete their own subscriptions"
on public.subscriptions for delete to authenticated
using ((select auth.uid()) = user_id);

create index if not exists subscriptions_user_id_next_date_idx
on public.subscriptions (user_id, next_date);

-- Enable live cross-device updates for the app.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'subscriptions'
  ) then
    alter publication supabase_realtime add table public.subscriptions;
  end if;
end
$$;
