-- Liberty Hub: Open Chat and name colors.
-- Run accounts.sql, announcements.sql and schema.sql first (you already have).
-- Supabase > SQL Editor > New query > paste all of this > Run. Safe to run twice.

create table if not exists private.styles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  style text not null,
  changed_at timestamptz not null default now()
);
create table if not exists private.chat (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(body) <= 500),
  removed boolean not null default false,
  rev bigint not null,
  created_at timestamptz not null default now()
);
create index if not exists chat_rev on private.chat (rev);
create index if not exists chat_user on private.chat (user_id, id desc);
create sequence if not exists private.chat_revs;
-- A row here means the person can remove messages ('mod') or was taken out of the chat ('blocked').
create table if not exists private.chat_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('mod', 'blocked'))
);
-- Who wrote a suggestion or report while signed in, so their name color can be shown.
create table if not exists private.entry_authors (
  entry_id bigint primary key references public.entries (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade
);
alter table private.styles enable row level security;
alter table private.chat enable row level security;
alter table private.chat_roles enable row level security;
alter table private.entry_authors enable row level security;
revoke all on private.styles, private.chat, private.chat_roles, private.entry_authors from public, anon, authenticated;
revoke all on sequence private.chat_revs from public, anon, authenticated;

-- The name to show. It has to match the name the person signs in with, so nobody can pose as someone else.
create or replace function private.account_name(p_user uuid) returns text
language sql stable set search_path = '' as $$
  select case
    when private.login_email(a.n) = a.mail and a.n ~ '^[A-Za-z0-9][A-Za-z0-9 _-]{1,18}[A-Za-z0-9]$' then a.n
    when a.mail ~ '^[a-z0-9][a-z0-9._-]{1,18}[a-z0-9]@fashionfunds\.github\.io$' then replace(split_part(a.mail, '@', 1), '.', ' ')
    else coalesce((select p.name from private.posters p where p.user_id = p_user), 'Member') end
  from (select lower(u.email) as mail, btrim(regexp_replace(coalesce(u.raw_user_meta_data->>'display_name', ''), '\s+', ' ', 'g')) as n
        from auth.users u where u.id = p_user) a;
$$;
create or replace function private.chat_role(p_user uuid) returns text
language sql stable set search_path = '' as $$
  select case when exists (select 1 from private.posters where user_id = p_user and owner) then 'owner'
    else coalesce((select role from private.chat_roles where user_id = p_user), '') end;
$$;

-- p_rev is the last change this copy of the hub has seen. 0 gets the newest 100 messages.
create or replace function public.chat_read(p_rev bigint default 0) returns json
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); my_role text; list json; last_rev bigint; first_time boolean := coalesce(p_rev, 0) <= 0;
begin
  if me is null or not exists (select 1 from auth.users where id = me) then raise exception 'not_allowed'; end if;
  my_role := private.chat_role(me);
  if my_role = 'blocked' then return json_build_object('role', my_role, 'rev', 0, 'messages', '[]'::json); end if;
  with picked as (
    (select c.* from private.chat c where first_time and not c.removed order by c.id desc limit 100)
    union all
    (select c.* from private.chat c where not first_time and c.rev > p_rev order by c.rev limit 200)
  ), people as (
    select d.user_id, private.account_name(d.user_id) as name, private.chat_role(d.user_id) as role, s.style
    from (select distinct user_id from picked) d left join private.styles s on s.user_id = d.user_id
  )
  select coalesce(json_agg(case when p.removed then json_build_object('id', p.id, 'removed', true)
      else json_build_object('id', p.id, 'name', w.name, 'role', w.role, 'style', w.style, 'body', p.body, 'at', p.created_at, 'mine', p.user_id = me) end order by p.id), '[]'::json),
    max(p.rev) into list, last_rev
  from picked p join people w on w.user_id = p.user_id;
  if first_time then select max(rev) into last_rev from private.chat; end if;
  return json_build_object('role', my_role, 'rev', coalesce(last_rev, p_rev, 0), 'messages', list);
end $$;

-- The newest message number, for the dot on the tab.
create or replace function public.chat_top() returns bigint
language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null or private.chat_role(auth.uid()) = 'blocked' then 0
    else coalesce((select max(id) from private.chat where not removed), 0) end;
$$;

-- Limits: 5 messages in 10 seconds and 300 an hour for each person, 150 a minute for everyone together.
create or replace function public.chat_send(p_body text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); t text; new_id bigint;
begin
  if me is null then raise exception 'not_allowed'; end if;
  if private.chat_role(me) = 'blocked' then raise exception 'chat_blocked'; end if;
  -- Control characters and ones that flip text direction are taken out.
  t := btrim(regexp_replace(regexp_replace(coalesce(p_body, ''), '[\u0001-\u001F\u007F-\u009F\u2028\u2029]+', ' ', 'g'), '[\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]', '', 'g'));
  if t !~ '[^\s\u200C\u200D\uFE0F]' then raise exception 'chat_empty'; end if;
  if char_length(t) > 500 then raise exception 'chat_long'; end if;
  perform pg_advisory_xact_lock(72015);
  if (select count(*) from private.chat where user_id = me and created_at > now() - interval '10 seconds') >= 5
     or (select count(*) from private.chat where user_id = me and created_at > now() - interval '1 hour') >= 300
     or (select count(*) from private.chat where id > (select coalesce(max(id), 0) - 200 from private.chat) and created_at > now() - interval '1 minute') >= 150 then
    raise exception 'rate_limited';
  end if;
  insert into private.chat (user_id, body, rev) values (me, t, nextval('private.chat_revs')) returning id into new_id;
  delete from private.chat where id <= new_id - 2000;   -- only the newest 2,000 are kept
  return new_id;
end $$;

-- People can remove their own. Moderators can remove anyone's except the owner's. The owner can remove any.
create or replace function public.chat_remove(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r text; w uuid;
begin
  if me is null then raise exception 'not_allowed'; end if;
  r := private.chat_role(me);
  perform pg_advisory_xact_lock(72015);
  select user_id into w from private.chat where id = p_id;
  if w is null then return; end if;
  if not (r = 'owner' or (r <> 'blocked' and w = me) or (r = 'mod' and private.chat_role(w) <> 'owner')) then raise exception 'not_allowed'; end if;
  update private.chat set removed = true, body = '', rev = nextval('private.chat_revs') where id = p_id and not removed;
end $$;

-- Owner only: choose who can remove messages, and take people out of the chat or let them back in.
create or replace function private.chat_person(p_name text) returns uuid
language plpgsql stable set search_path = '' as $$
declare u uuid;
begin
  if private.chat_role(auth.uid()) <> 'owner' or auth.uid() is null then raise exception 'not_allowed'; end if;
  select id into u from auth.users where lower(email) = private.login_email(p_name);
  if u is null then raise exception 'no_person'; end if;
  if private.chat_role(u) = 'owner' then raise exception 'is_owner'; end if;
  return u;
end $$;
create or replace function public.chat_mod(p_name text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.chat_person(p_name);
begin
  if p_on then insert into private.chat_roles values (u, 'mod') on conflict (user_id) do update set role = 'mod';
  else delete from private.chat_roles where user_id = u and role = 'mod'; end if;
  perform pg_advisory_xact_lock(72015);
  update private.chat set rev = nextval('private.chat_revs') where id in (select id from private.chat where user_id = u and not removed order by id desc limit 100);
end $$;
create or replace function public.chat_block(p_name text, p_on boolean, p_wipe boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.chat_person(p_name);
begin
  if p_on then insert into private.chat_roles values (u, 'blocked') on conflict (user_id) do update set role = 'blocked';
  else delete from private.chat_roles where user_id = u and role = 'blocked'; end if;
  perform pg_advisory_xact_lock(72015);
  if p_on and p_wipe then
    update private.chat set removed = true, body = '', rev = nextval('private.chat_revs') where user_id = u and not removed;
  else
    update private.chat set rev = nextval('private.chat_revs') where id in (select id from private.chat where user_id = u and not removed order by id desc limit 100);
  end if;
end $$;
create or replace function public.chat_people() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or private.chat_role(auth.uid()) <> 'owner' then raise exception 'not_allowed'; end if;
  return (select json_build_object('mods', coalesce(json_agg(n order by n) filter (where role = 'mod'), '[]'::json), 'blocked', coalesce(json_agg(n order by n) filter (where role = 'blocked'), '[]'::json))
    from (select private.account_name(user_id) as n, role from private.chat_roles) x);
end $$;

-- Name colors: one to three colors, a direction, and an optional glow. Nothing else is accepted.
create or replace function public.my_style() returns text
language sql stable security definer set search_path = '' as $$ select style from private.styles where user_id = auth.uid(); $$;
create or replace function public.save_style(p_style text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_allowed'; end if;
  if p_style is not null and p_style !~ '^#[0-9a-f]{6}(,#[0-9a-f]{6}){0,2}(@(0|45|90|135|180))?(\+glow)?$' then raise exception 'not_allowed'; end if;
  perform pg_advisory_xact_lock(72015);
  if exists (select 1 from private.styles where user_id = me and changed_at > now() - interval '2 seconds') then raise exception 'rate_limited'; end if;
  insert into private.styles values (me, coalesce(p_style, '')) on conflict (user_id) do update set style = excluded.style, changed_at = now();
  update private.chat set rev = nextval('private.chat_revs') where id in (select id from private.chat where user_id = me and not removed order by id desc limit 100);
end $$;

-- The three public lists, with each writer's name color.
create or replace function public.feed(p_kind text) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_kind = 'news' then
    return (select coalesce(json_agg(x), '[]'::json) from (
      select a.id, a.title, a.body, a.author, a.hearts, a.created_at, s.style from public.announcements a
      left join private.styles s on s.user_id = a.author_id order by a.id desc limit 50) x);
  elsif p_kind in ('suggestion', 'issue') then
    return (select coalesce(json_agg(x), '[]'::json) from (
      select e.id, e.title, e.body, e.game, e.name, e.status, e.created_at, s.style from public.entries e
      left join private.entry_authors w on w.entry_id = e.id left join private.styles s on s.user_id = w.user_id
      where e.kind = p_kind and not e.hidden order by e.created_at desc limit 100) x);
  end if;
  raise exception 'not_allowed';
end $$;
create or replace function public.post_entry_signed(p_kind text, p_title text, p_body text, p_game text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare new_id bigint;
begin
  if auth.uid() is null then raise exception 'not_allowed'; end if;
  new_id := public.post_entry(p_kind, p_title, p_body, p_game, private.account_name(auth.uid()));
  insert into private.entry_authors values (new_id, auth.uid());
  return new_id;
end $$;

revoke all on function private.account_name(uuid), private.chat_role(uuid), private.chat_person(text) from public, anon, authenticated;
revoke all on function public.chat_read(bigint), public.chat_top(), public.chat_send(text), public.chat_remove(bigint), public.chat_mod(text, boolean), public.chat_block(text, boolean, boolean),
  public.chat_people(), public.my_style(), public.save_style(text), public.feed(text), public.post_entry_signed(text, text, text, text) from public, anon, authenticated;
grant execute on function public.chat_read(bigint), public.chat_top(), public.chat_send(text), public.chat_remove(bigint), public.chat_mod(text, boolean), public.chat_block(text, boolean, boolean),
  public.chat_people(), public.my_style(), public.save_style(text), public.post_entry_signed(text, text, text, text) to authenticated;
grant execute on function public.feed(text) to anon, authenticated;
notify pgrst, 'reload schema';

-- You are the chat owner if you are the owner for announcements. If the hub does not show "Owner" next to
-- your name in the chat, run this with the name you sign in with:
--   select private.add_poster('Your account name', 'Name on announcements', true);
