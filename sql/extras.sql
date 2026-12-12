-- Whimzyy: feedback inbox. Run in Supabase > SQL Editor.
-- People can only send; you read the messages in Table Editor > feedback.
create table if not exists public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 1000),
  page text check (char_length(page) <= 80),
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;
drop policy if exists "feedback send" on public.feedback;
create policy "feedback send" on public.feedback for insert to authenticated with check (auth.uid() = user_id);

create or replace function public.feedback_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.feedback where user_id = new.user_id and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'too many messages, try again later';
  end if;
  return new;
end $$;
drop trigger if exists feedback_limit on public.feedback;
create trigger feedback_limit before insert on public.feedback for each row execute function public.feedback_limit();
