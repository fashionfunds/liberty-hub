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
