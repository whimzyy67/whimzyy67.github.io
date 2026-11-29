-- Whimzyy follow requests + notifications. Run ONCE in Supabase > SQL Editor > New query > Run.
-- Run growth.sql and daydump.sql first. Safe to run again.

-- 1. every follow is either 'accepted' or 'pending' (a request waiting for a private account to answer)
alter table public.follows add column if not exists status text not null default 'accepted';
alter table public.follows drop constraint if exists follows_status_check;
alter table public.follows add constraint follows_status_check check (status in ('pending','accepted'));

-- the server decides the status (nobody can approve themselves): public account = accepted, private = pending
create or replace function public.follows_set_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles p where p.user_id = new.followee_id and p.progress_public and p.dump_public) then
    new.status := 'accepted';
  else
    new.status := 'pending';
  end if;
  return new;
end $$;
drop trigger if exists follows_set_status on public.follows;
create trigger follows_set_status before insert on public.follows for each row execute function public.follows_set_status();

-- who may do what
drop policy if exists "see my follows"   on public.follows;
drop policy if exists "follow someone"   on public.follows;
drop policy if exists "unfollow someone" on public.follows;
drop policy if exists "answer request"   on public.follows;
create policy "see my follows"   on public.follows for select using (auth.uid() = follower_id or auth.uid() = followee_id);
create policy "follow someone"   on public.follows for insert with check (auth.uid() = follower_id);
-- the follower can unfollow / cancel a request; the person being followed can deny (or remove a follower)
create policy "unfollow someone" on public.follows for delete using (auth.uid() = follower_id or auth.uid() = followee_id);
-- only the person being followed can accept, and only the status column can change
create policy "answer request"   on public.follows for update using (auth.uid() = followee_id) with check (auth.uid() = followee_id and status = 'accepted');
revoke update on public.follows from authenticated;
grant update (status) on public.follows to authenticated;

-- 2. progress and day dump are for the person and their ACCEPTED followers (public accounts accept everyone straight away)
create or replace function public.can_see_dump(owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() = owner
      or exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.followee_id = owner and f.status = 'accepted');
$$;
grant execute on function public.can_see_dump(uuid) to authenticated;

create or replace view public.public_profiles as
  select p.user_id, p.username, p.display_name, p.progress_public,
         case when p.progress_public or p.user_id = auth.uid()
                or exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.followee_id = p.user_id and f.status = 'accepted')
              then p.progress end as progress,
         case when p.progress_public or p.user_id = auth.uid()
                or exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.followee_id = p.user_id and f.status = 'accepted')
              then p.today end as today,
         p.dump_public
  from public.profiles p;
grant select on public.public_profiles to authenticated;

-- 3. notifications (made by the database itself, so nobody can fake or spam them)
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,   -- who receives it
  actor_id   uuid not null references auth.users(id) on delete cascade,   -- who did it
  kind       text not null check (kind in ('followed','request','accepted','denied')),
  created_at timestamptz not null default now(),
  seen_at    timestamptz
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists "read my notifications"   on public.notifications;
drop policy if exists "update my notifications" on public.notifications;
drop policy if exists "clear my notifications"  on public.notifications;
create policy "read my notifications"   on public.notifications for select using (auth.uid() = user_id);
create policy "update my notifications" on public.notifications for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "clear my notifications"  on public.notifications for delete using (auth.uid() = user_id);
revoke all on public.notifications from authenticated;
grant select, delete on public.notifications to authenticated;
grant update (seen_at) on public.notifications to authenticated;

create or replace function public.follows_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    delete from public.notifications where user_id = new.followee_id and actor_id = new.follower_id and kind in ('followed','request');
    insert into public.notifications (user_id, actor_id, kind)
      values (new.followee_id, new.follower_id, case when new.status = 'pending' then 'request' else 'followed' end);
    return new;
  elsif tg_op = 'UPDATE' then
    if old.status = 'pending' and new.status = 'accepted' then
      delete from public.notifications where user_id = new.followee_id and actor_id = new.follower_id and kind = 'request';
      delete from public.notifications where user_id = new.follower_id and actor_id = new.followee_id and kind in ('accepted','denied');
      insert into public.notifications (user_id, actor_id, kind) values (new.follower_id, new.followee_id, 'accepted');
    end if;
    return new;
  else
    delete from public.notifications where user_id = old.followee_id and actor_id = old.follower_id and kind in ('followed','request');
    if old.status = 'pending' and auth.uid() = old.followee_id then      -- the other person said no
      delete from public.notifications where user_id = old.follower_id and actor_id = old.followee_id and kind in ('accepted','denied');
      insert into public.notifications (user_id, actor_id, kind) values (old.follower_id, old.followee_id, 'denied');
    end if;
    return old;
  end if;
end $$;
drop trigger if exists follows_notify on public.follows;
create trigger follows_notify after insert or update or delete on public.follows for each row execute function public.follows_notify();
