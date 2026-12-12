-- Whimzyy profile page. Run ONCE in Supabase > SQL Editor > New query > Run. Safe to run again.
-- Run sql/stories.sql first.

-- Who may see a person's followers / following lists:
--   themselves, anyone if the account is public, or an accepted follower if it is private.
create or replace function public.profile_can_see(target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() = target
      or exists (select 1 from public.profiles p where p.user_id = target and p.progress_public and p.dump_public)
      or exists (select 1 from public.follows f
                  where f.follower_id = auth.uid() and f.followee_id = target and f.status = 'accepted');
$$;

-- The two numbers on a profile (anyone logged in can see the counts)
create or replace function public.profile_counts(target uuid)
returns table (followers integer, following integer)
language sql stable security definer set search_path = public as $$
  select (select count(*)::int from public.follows where followee_id = target and status = 'accepted'),
         (select count(*)::int from public.follows where follower_id = target and status = 'accepted')
  where auth.uid() is not null;
$$;

-- The lists themselves ('followers' or 'following'), only when profile_can_see says yes
create or replace function public.profile_list(target uuid, kind text)
returns table (user_id uuid, username text, display_name text, avatar text)
language sql stable security definer set search_path = public as $$
  select p.user_id, p.username, p.display_name, p.avatar
    from public.follows f
    join public.profiles p
      on p.user_id = case when kind = 'followers' then f.follower_id else f.followee_id end
   where public.profile_can_see(target)
     and f.status = 'accepted'
     and ((kind = 'followers' and f.followee_id = target) or (kind = 'following' and f.follower_id = target))
   order by p.display_name
   limit 300;
$$;

revoke all on function public.profile_can_see(uuid) from public, anon;
revoke all on function public.profile_counts(uuid) from public, anon;
revoke all on function public.profile_list(uuid, text) from public, anon;
grant execute on function public.profile_can_see(uuid) to authenticated;
grant execute on function public.profile_counts(uuid) to authenticated;
grant execute on function public.profile_list(uuid, text) to authenticated;
