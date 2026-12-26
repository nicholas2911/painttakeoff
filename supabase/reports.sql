-- Problems and ideas sent from the app's "Report a problem".
--
-- Run once in the project's SQL Editor, after members.sql (safe to run
-- again). Every report lands in Table Editor > reports. discord.sql then
-- turns each one into a ticket.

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

revoke execute on function public.send_report(jsonb) from public, anon;
grant execute on function public.send_report(jsonb) to authenticated;
