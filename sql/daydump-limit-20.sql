-- Raise the Day Dump limit from 6 to 20 photos per day. Run in Supabase > SQL Editor.
create or replace function public.day_photos_limit() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.day_photos where user_id = new.user_id and day = new.day) >= 20 then
    raise exception 'Day dump is full (20 photos per day)';
  end if;
  return new;
end $$;
