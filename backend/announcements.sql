-- Liberty Hub: announcements. Everyone can read and heart. Only people you add can post.
-- Supabase > SQL Editor > New query > paste all of this > Run. Safe to run twice.
create schema if not exists private;
revoke all on schema private from public;

create table if not exists private.posters (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  owner boolean not null default false
);
create table if not exists public.announcements (
  id bigint generated always as identity primary key,
  title text not null check (char_length(title) between 3 and 100),
  body text not null default '' check (char_length(body) <= 2000),
  author text not null,
  author_id uuid,
  hearts integer not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists private.hearts (
  announcement_id bigint references public.announcements (id) on delete cascade,
  device uuid,
  primary key (announcement_id, device)
);
create table if not exists private.heart_hits (who text not null, at timestamptz not null default now());
alter table private.posters enable row level security;
alter table private.hearts enable row level security;
alter table private.heart_hits enable row level security;

-- The public key can only read announcements. Every change goes through the functions below.
alter table public.announcements enable row level security;
revoke all on public.announcements from anon, authenticated;
grant select (id, title, body, author, hearts, created_at) on public.announcements to anon, authenticated;
drop policy if exists "read all" on public.announcements;
create policy "read all" on public.announcements for select to anon, authenticated using (true);

create or replace function public.my_poster() returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('name', name, 'owner', owner) from private.posters where user_id = auth.uid();
$$;

create or replace function public.post_announcement(p_title text, p_body text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare who_ text; new_id bigint;
begin
  select name into who_ from private.posters where user_id = auth.uid();
  if who_ is null then raise exception 'not_allowed'; end if;
  insert into public.announcements (title, body, author, author_id)
  values (btrim(p_title), btrim(coalesce(p_body, '')), who_, auth.uid()) returning id into new_id;
  return new_id;
end $$;

-- You can delete any announcement. People you added can delete their own.
create or replace function public.delete_announcement(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.announcements a where a.id = p_id and exists (
    select 1 from private.posters p where p.user_id = auth.uid() and (p.owner or a.author_id = p.user_id));
  if not found then raise exception 'not_allowed'; end if;
end $$;

-- One heart per copy of the hub. Limited to 60 changes an hour per connection.
create or replace function public.heart_announcement(p_id bigint, p_device uuid, p_on boolean) returns integer
language plpgsql security definer set search_path = '' as $$
declare h json; who_ text; total integer;
begin
  if p_device is null then raise exception 'not_allowed'; end if;
  h := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  who_ := md5(coalesce(h->>'cf-connecting-ip', h->>'x-forwarded-for', 'unknown'));
  delete from private.heart_hits where at < now() - interval '1 hour';
  if (select count(*) from private.heart_hits where who = who_) >= 60 then raise exception 'rate_limited'; end if;
  insert into private.heart_hits (who) values (who_);
  perform 1 from public.announcements where id = p_id for update;
  if not found then raise exception 'gone'; end if;
  if p_on then insert into private.hearts values (p_id, p_device) on conflict do nothing;
  else delete from private.hearts where announcement_id = p_id and device = p_device; end if;
  select count(*) into total from private.hearts where announcement_id = p_id;
  update public.announcements set hearts = total where id = p_id;
  return total;
end $$;

revoke all on function public.my_poster(), public.post_announcement(text, text), public.delete_announcement(bigint), public.heart_announcement(bigint, uuid, boolean) from public, anon, authenticated;
grant execute on function public.my_poster(), public.post_announcement(text, text), public.delete_announcement(bigint) to authenticated;
grant execute on function public.heart_announcement(bigint, uuid, boolean) to anon, authenticated;

-- Run these yourself in the SQL Editor to choose who can post:
--   select private.add_poster('you@example.com', 'Name to show', true);    (true = you, the owner)
--   select private.add_poster('friend@example.com', 'Their name');
--   select private.remove_poster('friend@example.com');
create or replace function private.add_poster(p_email text, p_name text, p_owner boolean default false) returns text
language plpgsql set search_path = '' as $$
declare u uuid;
begin
  select id into u from auth.users where lower(email) = lower(btrim(p_email));
  if u is null then return 'No account with that email yet. Add it under Authentication > Users first.'; end if;
  insert into private.posters values (u, p_name, p_owner) on conflict (user_id) do update set name = excluded.name, owner = excluded.owner;
  return p_name || ' can now post announcements.';
end $$;
create or replace function private.remove_poster(p_email text) returns text
language plpgsql set search_path = '' as $$
begin
  delete from private.posters where user_id in (select id from auth.users where lower(email) = lower(btrim(p_email)));
  return case when found then 'They can no longer post.' else 'They were not on the list.' end;
end $$;
revoke all on function private.add_poster(text, text, boolean), private.remove_poster(text) from public;
