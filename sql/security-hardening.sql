-- Whimzyy security hardening. Run ONCE in Supabase > SQL Editor (safe to run again).
-- Nothing here deletes anyone's data.

-- 1) Remove the leftover admin tables
drop table if exists public.app_settings;
drop table if exists public.app_admins;

-- 2) Upload limits: images only, 10 MB each (both buckets are already private)
update storage.buckets
   set file_size_limit = 10485760,
       allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif','image/avif','image/heic','image/heif']
 where id in ('vision', 'daydump');

-- 3) The username search list is for logged-in people only (visitors who are not logged in can no longer list everyone)
revoke all on public.public_profiles from anon;
grant select on public.public_profiles to authenticated;

-- 4) Follows: nobody can follow themselves, and nobody can rewrite who follows whom
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'follows_not_self') then
    alter table public.follows add constraint follows_not_self check (follower_id <> followee_id) not valid;
  end if;
end $$;

create or replace function public.follows_lock_ids() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.follower_id <> old.follower_id or new.followee_id <> old.followee_id then
    raise exception 'You can only answer a follow request, not change it.';
  end if;
  return new;
end $$;

drop trigger if exists follows_lock_ids on public.follows;
create trigger follows_lock_ids before update on public.follows
  for each row execute function public.follows_lock_ids();

-- 5) Reports: at most 10 per hour per person (stops report spam)
create or replace function public.study_reports_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.study_reports r
       where r.reporter_id = new.reporter_id and r.created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many reports. Try again later.';
  end if;
  return new;
end $$;

drop trigger if exists study_reports_limit on public.study_reports;
create trigger study_reports_limit before insert on public.study_reports
  for each row execute function public.study_reports_limit();
