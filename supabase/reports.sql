-- Problems and ideas sent from the app's "Report a problem".
--
-- Run once in the project's SQL Editor, after members.sql (safe to run
-- again). Every report lands in Table Editor > reports. To also open a ticket
-- in Discord or Slack for each one, save the channel's webhook address under
-- the name report_webhook in Integrations > Vault. Paste it there and nowhere
-- else: anyone who has it can post in the channel.
--   Discord: the webhook must belong to a Forum channel. Each report becomes
--     its own post there.
--   Slack: an Incoming Webhook. Each report becomes a message.
-- To have the ticket tag the person, put their Discord or Slack member ID
-- (not their name) in members > chat_id.

create extension if not exists pg_net;

alter table public.members add column if not exists chat_id text not null default '';

create table if not exists public.reports (
  id bigint generated always as identity primary key,
  -- Made by the app, so a report sent twice is filed once.
  key uuid not null unique,
  -- Deleting someone's account deletes their reports too.
  member uuid not null references public.members (id) on delete cascade,
  sent timestamptz not null default now(),
  -- Yours to change: new, fixing, fixed, no
  status text not null default 'new',
  kind text not null check (kind in ('broken', 'numbers', 'idea')),
  message text not null,
  trade text not null default '',
  place text not null default '',
  version text not null default '',
  detail text not null default '',
  note text not null default ''
);
create index if not exists reports_member_sent on public.reports (member, sent);

-- The app can't read or write the table. send_report is the only way in.
alter table public.reports enable row level security;
revoke all on table public.reports from anon, authenticated;

create or replace function public.send_report(report jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.members;
  k uuid;
  found bigint;
  body text := left(btrim(coalesce(report ->> 'message', '')), 3000);
begin
  select * into me from public.members where id = auth.uid();
  if me.id is null or not public.is_invited(me.email) then
    raise exception 'not_invited' using errcode = 'PT403';
  end if;
  k := (report ->> 'key')::uuid;
  if k is null or body = '' then
    raise exception 'empty_report' using errcode = 'PT400';
  end if;

  select r.id into found from public.reports as r where r.key = k and r.member = me.id;
  if found is not null then
    return jsonb_build_object('id', found);
  end if;
  if (select count(*) from public.reports as r where r.member = me.id and r.sent > now() - interval '1 day') >= 30 then
    raise exception 'too_many_reports' using errcode = 'PT429';
  end if;

  insert into public.reports as r (key, member, kind, message, trade, place, version, detail)
  values (
    k,
    me.id,
    case when report ->> 'kind' in ('numbers', 'idea') then report ->> 'kind' else 'broken' end,
    body,
    left(coalesce(report ->> 'trade', ''), 60),
    left(coalesce(report ->> 'place', ''), 60),
    left(coalesce(report ->> 'version', ''), 20),
    left(coalesce(report ->> 'detail', ''), 500)
  )
  returning r.id into found;
  return jsonb_build_object('id', found);
end;
$$;

-- What a report looks like as a ticket. No email address: other people can
-- be in the channel.
create or replace function public.report_ticket(r public.reports, m public.members, slack boolean)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  label text := case r.kind when 'numbers' then 'Numbers look wrong' when 'idea' then 'Idea' else 'Broken' end;
  who text := coalesce(nullif(btrim(m.name), ''), 'A tester');
  about text := concat_ws(' · ', nullif(r.trade, ''), nullif(r.place, ''), nullif('version ' || r.version, 'version '));
  first_line text := btrim(split_part(translate(r.message, E'\r\t', '  '), E'\n', 1));
  words text := r.message;
  tag text;
begin
  if r.detail <> '' then
    words := words || E'\n\nError: ' || r.detail;
  end if;
  if slack then
    -- Slack reads <...> as links and tags, so what people type is made plain.
    words := replace(replace(replace(words, '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
    who := replace(replace(replace(who, '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
    if m.chat_id ~ '^[UW][A-Z0-9]{6,20}$' then
      who := who || ' (<@' || m.chat_id || '>)';
    end if;
    return jsonb_build_object('text', '*#' || r.id || ' ' || label || '* from ' || who || E'\n' || about || E'\n\n' || words);
  end if;
  tag := case when m.chat_id ~ '^[0-9]{15,20}$' then m.chat_id end;
  return jsonb_build_object(
    'thread_name', left('#' || r.id || ' ' || label || ': ' || first_line, 100),
    'content', left('From ' || who, 200) || coalesce(' <@' || tag || '>', ''),
    'embeds', jsonb_build_array(jsonb_build_object(
      'title', '#' || r.id || ' ' || label,
      'description', left(words, 4000),
      'footer', jsonb_build_object('text', left(about, 300))
    )),
    -- Only the person who wrote it can be tagged, whatever the text says.
    'allowed_mentions', jsonb_build_object('parse', '[]'::jsonb, 'users', case when tag is null then '[]'::jsonb else jsonb_build_array(tag) end)
  );
end;
$$;

-- Runs after each new report. Whatever goes wrong here, the report stays.
create or replace function public.post_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  hook text;
  m public.members;
  slack boolean;
begin
  select btrim(decrypted_secret) into hook from vault.decrypted_secrets where name = 'report_webhook';
  slack := hook like 'https://hooks.slack.com/services/%';
  if slack or hook like 'https://discord.com/api/webhooks/%' then
    select * into m from public.members where id = new.member;
    perform net.http_post(url := hook, body := public.report_ticket(new, m, slack), timeout_milliseconds := 10000);
  end if;
  return new;
exception when others then
  raise warning 'report % was saved but not posted: %', new.id, sqlstate;
  return new;
end;
$$;

drop trigger if exists post_report on public.reports;
create trigger post_report after insert on public.reports
for each row execute function public.post_report();

revoke execute on function public.send_report(jsonb) from public, anon;
grant execute on function public.send_report(jsonb) to authenticated;
revoke execute on function public.report_ticket(public.reports, public.members, boolean) from public, anon, authenticated;
revoke execute on function public.post_report() from public, anon, authenticated;
