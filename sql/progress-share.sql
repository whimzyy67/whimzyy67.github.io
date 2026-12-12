-- Whimzyy: share Habits / Productivity / Dayverse summaries on profiles.
-- Run in Supabase > SQL Editor AFTER sql/stories.sql and sql/profile-page.sql.
-- Only small summaries are stored (never journal text). Each person writes only their own row.

create table if not exists public.progress_shares (
  user_id uuid primary key references auth.users(id) on delete cascade,
  habits jsonb,
  productivity jsonb,
  dayverse jsonb,
  updated_at timestamptz not null default now()
);
alter table public.progress_shares enable row level security;

drop policy if exists "shares own all" on public.progress_shares;
create policy "shares own all" on public.progress_shares
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- nobody else can read the table directly; others go through get_shared() below.

-- What a viewer may see: a section only if the owner switched it on AND the viewer may see the profile
-- (public account, accepted follower, or the owner).
create or replace function public.get_shared(target uuid)
returns table (habits jsonb, productivity jsonb, dayverse jsonb, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select
    case when p.share_habits       then s.habits       end,
    case when p.share_productivity then s.productivity end,
    case when p.share_dayverse     then s.dayverse     end,
    s.updated_at
  from public.profiles p
  left join public.progress_shares s on s.user_id = p.user_id
  where p.user_id = target
    and auth.uid() is not null
    and public.profile_can_see(target);
$$;
revoke all on function public.get_shared(uuid) from public, anon;
grant execute on function public.get_shared(uuid) to authenticated;
