-- Liberty Hub: shared suggestions and issue reports.
-- Supabase > SQL Editor > New query > paste all of this > Run. Safe to run twice.
create table if not exists public.entries (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('suggestion','issue')),
  title text not null check (char_length(title) between 3 and 100),
  body text not null default '' check (char_length(body) <= 1000),
  game text not null default '' check (char_length(game) <= 80),
  name text not null default '' check (char_length(name) <= 30),
  status text not null default 'new' check (status in ('new','planned','working on it','done','closed')),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists entries_kind_time on public.entries (kind, created_at desc);

-- Anyone can read posts that are not hidden. Nobody can edit or delete with the public key.
alter table public.entries enable row level security;
revoke all on public.entries from anon, authenticated;
grant select on public.entries to anon, authenticated;
drop policy if exists "read visible" on public.entries;
create policy "read visible" on public.entries for select to anon, authenticated using (not hidden);

-- Posting goes through this function, which limits spam: 5 an hour per person, 200 an hour in total.
create schema if not exists private;
revoke all on schema private from public;
create table if not exists private.posts (who text not null, at timestamptz not null default now());

create or replace function public.post_entry(p_kind text, p_title text, p_body text, p_game text, p_name text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare h json; who_ text; new_id bigint;
begin
  h := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  who_ := md5(coalesce(h->>'cf-connecting-ip', h->>'x-forwarded-for', 'unknown'));
  perform pg_advisory_xact_lock(72014);
  delete from private.posts where at < now() - interval '1 hour';
  if (select count(*) from private.posts where who = who_) >= 5
     or (select count(*) from private.posts) >= 200 then
    raise exception 'rate_limited';
  end if;
  insert into public.entries (kind, title, body, game, name)
  values (p_kind, btrim(p_title), btrim(coalesce(p_body,'')), btrim(coalesce(p_game,'')), btrim(coalesce(p_name,'')))
  returning id into new_id;
  insert into private.posts (who) values (who_);
  return new_id;
end $$;
revoke all on function public.post_entry(text,text,text,text,text) from public;
grant execute on function public.post_entry(text,text,text,text,text) to anon, authenticated;
