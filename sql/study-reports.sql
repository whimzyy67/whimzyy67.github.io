-- Study reports: students can report a video in the Global study room.
-- Run this ONCE in Supabase: SQL Editor -> New query -> paste -> Run.
-- Reports can only be added by logged-in users, for themselves. Nobody can read them from the website:
-- you read them in Supabase under Table Editor -> study_reports.

create table if not exists public.study_reports (
  id          bigint generated always as identity primary key,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reported_id uuid not null,
  room        text,
  reason      text,
  created_at  timestamptz not null default now()
);

alter table public.study_reports enable row level security;

drop policy if exists "report as myself" on public.study_reports;
create policy "report as myself" on public.study_reports
  for insert to authenticated
  with check (reporter_id = auth.uid() and reported_id <> auth.uid());
