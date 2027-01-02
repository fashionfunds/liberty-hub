-- Liberty Hub: accounts. Saved configs and favorites for people who sign in.
-- Supabase > SQL Editor > New query > paste all of this > Run. Safe to run twice.
create table if not exists public.configs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  game text not null check (game ~ '^[a-z0-9][a-z0-9-]{0,49}$'),
  name text not null check (char_length(name) between 1 and 40),
  data text not null check (char_length(data) between 1 and 32768),
  updated_at timestamptz not null default now(),
  unique (user_id, game, name)
);
create table if not exists public.favorites (
  user_id uuid primary key references auth.users (id) on delete cascade,
  games text[] not null default '{}' check (cardinality(games) <= 200)
);
-- Each person can only read or delete their own. Saving goes through the functions below.
alter table public.configs enable row level security;
alter table public.favorites enable row level security;
revoke all on public.configs, public.favorites from anon, authenticated;
grant select, delete on public.configs to authenticated;
grant select on public.favorites to authenticated;
drop policy if exists "read own" on public.configs;
create policy "read own" on public.configs for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "delete own" on public.configs;
create policy "delete own" on public.configs for delete to authenticated using (user_id = (select auth.uid()));
drop policy if exists "read own" on public.favorites;
create policy "read own" on public.favorites for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.save_config(p_game text, p_name text, p_data text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); n text := btrim(p_name); out_id bigint;
begin
  if me is null then raise exception 'not_allowed'; end if;
  perform 1 from auth.users where id = me for update;
  if not exists (select 1 from public.configs where user_id = me and game = p_game and name = n)
     and ((select count(*) from public.configs where user_id = me and game = p_game) >= 10
       or (select count(*) from public.configs where user_id = me) >= 100) then
    raise exception 'too_many';
  end if;
  insert into public.configs (user_id, game, name, data) values (me, p_game, n, p_data)
  on conflict (user_id, game, name) do update set data = excluded.data, updated_at = now() returning id into out_id;
  return out_id;
end $$;

create or replace function public.save_favorites(p_games text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_allowed'; end if;
  if exists (select 1 from unnest(p_games) g where g is null or g !~ '^[a-z0-9][a-z0-9-]{0,49}$') then raise exception 'not_allowed'; end if;
  insert into public.favorites values (auth.uid(), coalesce(p_games, '{}')) on conflict (user_id) do update set games = excluded.games;
end $$;

-- Deletes the signed-in person's own account, configs and favorites.
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_allowed'; end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.save_config(text, text, text), public.save_favorites(text[]), public.delete_account() from public, anon, authenticated;
grant execute on function public.save_config(text, text, text), public.save_favorites(text[]), public.delete_account() to authenticated;

-- Name and password accounts. Supabase needs something shaped like an email, so the name is turned into
-- one that receives no mail: "Night Owl" becomes night.owl@fashionfunds.github.io. Nobody ever sees it in the hub.
create schema if not exists private;
create or replace function private.login_email(p_name text) returns text
language sql immutable set search_path = '' as $$
  select case when position('@' in p_name) > 0 then lower(btrim(p_name))
    else replace(lower(regexp_replace(btrim(p_name), '\s+', ' ', 'g')), ' ', '.') || '@fashionfunds.github.io' end;
$$;

-- Run these yourself in the SQL Editor, with the name people sign in with:
--   select private.add_poster('Liberty', 'Liberty', true);      (account name, name shown on announcements, true = owner)
--   select private.remove_poster('Night Owl');
--   select private.reset_password('Night Owl', 'a-new-password');
create or replace function private.add_poster(p_email text, p_name text, p_owner boolean default false) returns text
language plpgsql set search_path = '' as $$
declare u uuid;
begin
  select id into u from auth.users where lower(email) = private.login_email(p_email);
  if u is null then return 'No account with that name yet. Create it in the hub first.'; end if;
  insert into private.posters values (u, p_name, p_owner) on conflict (user_id) do update set name = excluded.name, owner = excluded.owner;
  return p_name || ' can now post announcements.';
end $$;
create or replace function private.remove_poster(p_email text) returns text
language plpgsql set search_path = '' as $$
begin
  delete from private.posters where user_id in (select id from auth.users where lower(email) = private.login_email(p_email));
  return case when found then 'They can no longer post.' else 'They were not on the list.' end;
end $$;
create or replace function private.reset_password(p_name text, p_new text) returns text
language plpgsql set search_path = '' as $$
declare u uuid;
begin
  if char_length(p_new) < 8 then return 'Use at least 8 characters.'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_new, extensions.gen_salt('bf', 10)), updated_at = now()
    where lower(email) = private.login_email(p_name) returning id into u;
  if u is null then return 'No account with that name.'; end if;
  delete from auth.sessions where user_id = u;   -- signs out every PC that was using the old password
  return 'Password changed.';
end $$;
revoke all on function private.login_email(text), private.add_poster(text, text, boolean), private.remove_poster(text), private.reset_password(text, text) from public;
