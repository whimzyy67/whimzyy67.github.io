-- Run this ONCE in Supabase > SQL Editor (it is safe to run again).
-- It creates the on/off switches the admin page controls.

create table if not exists public.app_settings (
  key   text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.app_admins (
  user_id uuid primary key
);

insert into public.app_settings (key, value) values ('rewards_enabled', 'true'::jsonb)
on conflict (key) do nothing;

alter table public.app_settings enable row level security;
alter table public.app_admins  enable row level security;

-- everyone (even logged-out visitors) may READ the switches
drop policy if exists "read settings" on public.app_settings;
create policy "read settings" on public.app_settings for select using (true);

-- only people listed in app_admins may CHANGE them
drop policy if exists "admins change settings" on public.app_settings;
create policy "admins change settings" on public.app_settings for update
  using (exists (select 1 from public.app_admins a where a.user_id = auth.uid()))
  with check (exists (select 1 from public.app_admins a where a.user_id = auth.uid()));

-- an admin may see whether they are an admin (nobody can add admins from the website)
drop policy if exists "see myself" on public.app_admins;
create policy "see myself" on public.app_admins for select using (user_id = auth.uid());

-- ===== STEP 2: make YOURSELF the admin =====
-- 1) log in on the admin page, it shows "Your user id"
-- 2) paste it below (keep the quotes), remove the two dashes at the start, and run this line:
-- insert into public.app_admins (user_id) values ('PASTE-YOUR-USER-ID-HERE') on conflict do nothing;
