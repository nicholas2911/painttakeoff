-- Discord: linking someone's account, and a private ticket for each report.
--
-- Run once in the SQL Editor, after reports.sql (safe to run again). The work
-- is done by the Edge Function discord-connect, which holds the bot's keys as
-- secrets (DISCORD_BOT_TOKEN, DISCORD_CLIENT_SECRET). Turn "Verify JWT" off
-- for it: Discord sends people's browsers there.
--
-- To build the server's channels and roles, or put them right again:
--   select public.discord_setup();
-- then, a few seconds later:
--   select setup_result from public.discord;

create extension if not exists pg_net;

alter table public.members add column if not exists discord_id text not null default '';
alter table public.members add column if not exists discord_name text not null default '';
-- The ticket's id in Discord. Empty: not posted yet.
alter table public.reports add column if not exists ticket text not null default '';
alter table public.reports add column if not exists ticket_tried timestamptz;
alter table public.reports add column if not exists ticket_tries int not null default 0;

-- One row: which server and channels. Nothing in it is secret.
create table if not exists public.discord (
  one boolean primary key default true check (one),
  app_id text not null,
  guild text not null default '',
  owner text not null default '',
  tester_role text not null default '',
  support text not null default '',
  owner_only text not null default '',
  setup_asked timestamptz,
  setup_result text not null default ''
);
insert into public.discord (app_id) values ('1586222496733069397') on conflict do nothing;

-- Someone partway through linking. Each works once, for 15 minutes.
create table if not exists public.discord_links (
  state text primary key,
  member uuid not null references public.members (id) on delete cascade,
  made timestamptz not null default now()
);

alter table public.discord enable row level security;
alter table public.discord_links enable row level security;
revoke all on table public.discord from anon, authenticated;
revoke all on table public.discord_links from anon, authenticated;

-- Wake the Edge Function. It carries no secret and needs none: the function
-- only ever does work it finds waiting in these tables.
create or replace function public.discord_call(job text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform net.http_post(
    url := 'https://jfqoswblgevjhrddbada.supabase.co/functions/v1/discord-connect',
    body := jsonb_build_object('job', job),
    timeout_milliseconds := 20000
  );
end;
$$;

-- ---------- called by the app, as the person signed in ----------

create or replace function public.discord_me()
returns public.members
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me public.members;
begin
  select * into me from public.members where id = auth.uid();
  if me.id is null or not public.is_invited(me.email) then
    raise exception 'not_invited' using errcode = 'PT403';
  end if;
  return me;
end;
$$;

create or replace function public.my_discord()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.members := public.discord_me();
begin
  -- A ticket that couldn't be posted gets another go when anyone opens the app.
  if exists (select 1 from public.reports where ticket = '' and ticket_tries < 8 and coalesce(ticket_tried, sent) < now() - interval '5 minutes') then
    perform public.discord_call('tickets');
  end if;
  return jsonb_build_object('ready', exists (select 1 from public.discord where support <> ''), 'name', me.discord_name);
end;
$$;

create or replace function public.start_discord()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.members := public.discord_me();
  d public.discord;
  s text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  select * into d from public.discord;
  if coalesce(d.support, '') = '' then
    raise exception 'discord_not_ready' using errcode = 'PT409';
  end if;
  delete from public.discord_links where member = me.id or made < now() - interval '1 hour';
  insert into public.discord_links (state, member) values (s, me.id);
  return jsonb_build_object('url',
    'https://discord.com/oauth2/authorize?response_type=code&scope=identify%20guilds.join&client_id=' || d.app_id
    || '&redirect_uri=https%3A%2F%2Fjfqoswblgevjhrddbada.supabase.co%2Ffunctions%2Fv1%2Fdiscord-connect&state=' || s);
end;
$$;

create or replace function public.stop_discord()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.members := public.discord_me();
begin
  delete from public.discord_links where member = me.id;
  update public.members set discord_id = '', discord_name = '' where id = me.id;
  return '{}'::jsonb;
end;
$$;

-- ---------- called only by the Edge Function ----------

create or replace function public.discord_settings()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select to_jsonb(d) from public.discord as d;
$$;

-- Who this link belongs to, once.
create or replace function public.take_discord_link(link text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  who uuid;
begin
  delete from public.discord_links as l
  where l.state = link and l.made > now() - interval '15 minutes'
  returning l.member into who;
  if not exists (select 1 from public.members as m where m.id = who and public.is_invited(m.email)) then
    who := null;
  end if;
  return jsonb_build_object('member', who);
end;
$$;

create or replace function public.save_discord(who uuid, discord text, called text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.members set discord_id = discord, discord_name = left(called, 100) where id = who;
  return '{}'::jsonb;
end;
$$;

-- Reports with no ticket yet. Taking one keeps others off it for 5 minutes,
-- so two calls at once don't post it twice.
create or replace function public.claim_reports()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  list jsonb;
begin
  if not exists (select 1 from public.discord where support <> '') then
    return jsonb_build_object('reports', '[]'::jsonb);
  end if;
  with mine as (
    select r.id from public.reports as r
    where r.ticket = '' and r.ticket_tries < 8 and (r.ticket_tried is null or r.ticket_tried < now() - interval '5 minutes')
    order by r.id
    limit 5
    for update skip locked
  ), taken as (
    update public.reports as r set ticket_tried = now(), ticket_tries = r.ticket_tries + 1
    from mine where r.id = mine.id
    returning r.*
  )
  -- No email address goes to Discord.
  select jsonb_agg(jsonb_build_object(
    'id', t.id, 'kind', t.kind, 'message', t.message, 'trade', t.trade, 'place', t.place,
    'version', t.version, 'detail', t.detail, 'name', m.name, 'discord', m.discord_id
  ) order by t.id) into list
  from taken as t join public.members as m on m.id = t.member;
  return jsonb_build_object('reports', coalesce(list, '[]'::jsonb));
end;
$$;

create or replace function public.set_ticket(report bigint, thread text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.reports set ticket = thread where id = report;
  return '{}'::jsonb;
end;
$$;

-- True once for each discord_setup(), so nobody else can start one.
create or replace function public.take_setup()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.discord set setup_asked = null, setup_result = 'working' where setup_asked > now() - interval '10 minutes';
  return jsonb_build_object('go', found);
end;
$$;

create or replace function public.save_setup(done jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.discord set
    guild = coalesce(done ->> 'guild', guild),
    owner = coalesce(done ->> 'owner', owner),
    tester_role = coalesce(done ->> 'tester_role', tester_role),
    support = coalesce(done ->> 'support', support),
    owner_only = coalesce(done ->> 'owner_only', owner_only),
    setup_result = coalesce(done ->> 'result', '')
  where one; -- Supabase refuses an update without a where
  return '{}'::jsonb;
end;
$$;

-- ---------- run by hand, in the SQL Editor ----------

create or replace function public.discord_setup()
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.discord set setup_asked = now(), setup_result = 'asked' where one;
  perform public.discord_call('setup');
  return 'Started. In a few seconds: select setup_result from public.discord;';
end;
$$;

-- Runs after each new report. Whatever goes wrong here, the report stays.
create or replace function public.report_filed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.discord_call('tickets');
  return new;
exception when others then
  raise warning 'report % was saved, but its ticket was not asked for: %', new.id, sqlstate;
  return new;
end;
$$;
drop trigger if exists report_filed on public.reports;
create trigger report_filed after insert on public.reports
for each row execute function public.report_filed();

-- Who may call what. Supabase opens new functions to everyone, so close them
-- all, then open each to the one that needs it.
do $$
declare
  f text;
begin
  foreach f in array array[
    'discord_call(text)', 'discord_me()', 'my_discord()', 'start_discord()', 'stop_discord()', 'discord_settings()',
    'take_discord_link(text)', 'save_discord(uuid, text, text)', 'claim_reports()', 'set_ticket(bigint, text)',
    'take_setup()', 'save_setup(jsonb)', 'discord_setup()', 'report_filed()'
  ] loop
    execute 'revoke execute on function public.' || f || ' from public, anon, authenticated, service_role';
  end loop;
  foreach f in array array['my_discord()', 'start_discord()', 'stop_discord()'] loop
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
  foreach f in array array[
    'discord_settings()', 'take_discord_link(text)', 'save_discord(uuid, text, text)', 'claim_reports()',
    'set_ticket(bigint, text)', 'take_setup()', 'save_setup(jsonb)'
  ] loop
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end;
$$;
