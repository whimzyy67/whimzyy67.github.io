-- Whimzyy: progress % and day dump are visible to others ONLY when the account is public.
-- Run once in Supabase > SQL Editor > New query > Run. Safe to run again.

-- day dump: the owner always, everyone else only if the account is public
create or replace function public.can_see_dump(owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() = owner
      or exists (select 1 from public.profiles p where p.user_id = owner and p.dump_public);
$$;
grant execute on function public.can_see_dump(uuid) to authenticated;

-- progress %: the owner always, everyone else only if the account is public
create or replace view public.public_profiles as
  select p.user_id, p.username, p.display_name, p.progress_public,
         case when p.progress_public or p.user_id = auth.uid() then p.progress end as progress,
         case when p.progress_public or p.user_id = auth.uid() then p.today end as today,
         p.dump_public
  from public.profiles p;
grant select on public.public_profiles to authenticated;
