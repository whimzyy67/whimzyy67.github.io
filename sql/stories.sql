-- Whimzyy stories + sharing switches. Run ONCE in Supabase > SQL Editor > New query > Run. Safe to run again.
-- Nothing here deletes any photo.

-- 1) The three "share my ..." switches (all off until the owner turns them on)
alter table public.profiles add column if not exists share_dayverse     boolean not null default false;
alter table public.profiles add column if not exists share_habits       boolean not null default false;
alter table public.profiles add column if not exists share_productivity boolean not null default false;

-- 2) Search list shows the switches too (still for logged-in people only)
create or replace view public.public_profiles as
  select user_id, username, display_name, progress_public,
         case when (progress_public or user_id = auth.uid()) then progress end as progress,
         case when (progress_public or user_id = auth.uid()) then today end    as today,
         dump_public, avatar,
         share_dayverse, share_habits, share_productivity
  from public.profiles p;
revoke all on public.public_profiles from anon;
grant select on public.public_profiles to authenticated;

-- 3) Who may see a Day Dump: you, everyone if your account is public, or your accepted followers if it is private
create or replace function public.can_see_dump(owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() = owner
      or exists (select 1 from public.profiles p where p.user_id = owner and p.dump_public)
      or exists (select 1 from public.follows f
                  where f.follower_id = auth.uid() and f.followee_id = owner and f.status = 'accepted');
$$;
grant execute on function public.can_see_dump(uuid) to authenticated;

-- 4) Story rule: other people only see photos from the last 24 hours. You always keep all of yours.
drop policy if exists "dump read" on public.day_photos;
create policy "dump read" on public.day_photos for select
  using (auth.uid() = user_id
         or (public.can_see_dump(user_id) and created_at > now() - interval '24 hours'));

drop policy if exists "daydump read" on storage.objects;
create policy "daydump read" on storage.objects for select
  using (bucket_id = 'daydump'
         and (   (storage.foldername(name))[1] = auth.uid()::text
              or (public.can_see_dump(((storage.foldername(name))[1])::uuid) and created_at > now() - interval '24 hours')));
