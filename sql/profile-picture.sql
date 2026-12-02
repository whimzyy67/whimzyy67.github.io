-- Whimzyy: profile pictures. Run once in Supabase > SQL Editor > New query > Run. Safe to run again.

alter table public.profiles add column if not exists avatar text;

-- the view other people read: same rules as before (progress only for public accounts or yourself) plus the picture
create or replace view public.public_profiles as
  select p.user_id, p.username, p.display_name, p.progress_public,
         case when p.progress_public or p.user_id = auth.uid() then p.progress end as progress,
         case when p.progress_public or p.user_id = auth.uid() then p.today end as today,
         p.dump_public,
         p.avatar
  from public.profiles p;
grant select on public.public_profiles to authenticated;
