-- The Activity page in the app: who is testing, and what they've reported.
-- Only the people in public.owners can open it. The one thing they can change
-- from there is the invite list, and only for people who never signed in.
--
-- Run once in the SQL Editor, after discord.sql and welcome.sql (safe to run again). Then
-- make yourself an owner, with the email you sign in to the app with:
--   insert into public.owners (member)
--   select id from public.members where lower(email) = lower('YOUR EMAIL')
--   on conflict do nothing;
-- Deleting a row there closes the page to them straight away.
--
-- It shows only what members, invites and reports already hold. Before
-- adding anything new about people, change what the app's sign-in page, the
-- download page and #start-here say we keep.

create table if not exists public.owners (
  member uuid primary key references public.members (id) on delete cascade
);
alter table public.owners enable row level security;
revoke all on table public.owners from anon, authenticated;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.owners as o where o.member = auth.uid());
$$;

-- Whether to show the app's Activity link. Says nothing about anyone else.
create or replace function public.am_owner()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('owner', public.is_owner());
$$;

create or replace function public.owner_activity()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_owner() then
    raise exception 'not_owner' using errcode = 'PT403';
  end if;
  return jsonb_build_object(
    'latest', (select d.last_release from public.discord as d),
    'people', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.name, 'company', m.company, 'email', m.email,
        'joined', m.joined, 'used', m.last_used, 'ends', m.ends_on, 'discord', m.discord_name,
        'invited', public.is_invited(m.email),
        'owner', exists (select 1 from public.owners as o where o.member = m.id),
        'tools', array_remove(array[
          case when m.paint then 'paint' end,
          case when m.walls then 'walls' end,
          case when m.flooring then 'flooring' end,
          case when m.gc then 'gc' end,
          case when m.exterior then 'exterior' end,
          case when m.electrical then 'electrical' end,
          case when m.plumbing then 'plumbing' end,
          case when m.concrete then 'concrete' end,
          case when m.hvac then 'hvac' end
        ], null)
      ) order by m.last_used desc), '[]'::jsonb)
      from public.members as m
    ),
    -- Invited, and never signed in.
    'waiting', (
      select coalesce(jsonb_agg(jsonb_build_object('email', btrim(i.email), 'invited', i.invited, 'note', i.note, 'welcome', coalesce(i.welcome, '')) order by i.invited desc, i.email), '[]'::jsonb)
      from public.invites as i
      where not exists (select 1 from public.members as m where lower(btrim(m.email)) = lower(btrim(i.email)))
    ),
    -- Every open one, and the newest 100 of the rest.
    'reports', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.id desc), '[]'::jsonb)
      from (
        select r.id, r.member, r.kind, r.message, r.trade, r.place, r.version, r.sent, r.status,
          r.closed is null and r.status in ('new', 'fixing') as open
        from public.reports as r
        order by (r.closed is null and r.status in ('new', 'fixing')) desc, r.id desc
        limit 100 + (select count(*) from public.reports as o where o.closed is null and o.status in ('new', 'fixing'))
      ) as t
    )
  );
end;
$$;

-- The invite box. `job` is add, again (send the welcome email again) or
-- remove. Saving a row sends the email (welcome.sql). Answers in one word.
create or replace function public.owner_invite(job text, address text, about text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  who text := lower(btrim(coalesce(address, '')));
  known boolean;
  listed public.invites;
  n int;
begin
  if not public.is_owner() then
    raise exception 'not_owner' using errcode = 'PT403';
  end if;
  known := exists (select 1 from public.members as m where lower(btrim(m.email)) = who);
  select * into listed from public.invites as i where lower(btrim(i.email)) = who limit 1;

  if job = 'add' then
    if length(who) > 254 or who !~ '^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;".]{2,}$' then
      return '{"result": "bad"}'::jsonb;
    end if;
    if listed.email is not null then
      return jsonb_build_object('result', case when known then 'member' else 'listed' end);
    end if;
    insert into public.invites (email, note) values (who, left(btrim(coalesce(about, '')), 200)) on conflict do nothing;
    get diagnostics n = row_count;
    return jsonb_build_object('result', case when n = 0 then 'listed' when known then 'back' else 'added' end);
  end if;

  -- The rest is only for people still waiting: a tester is never touched.
  if job not in ('again', 'remove') then
    return '{"result": "bad"}'::jsonb;
  elsif known then
    return '{"result": "member"}'::jsonb;
  elsif listed.email is null then
    return '{"result": "gone"}'::jsonb;
  elsif job = 'remove' then
    delete from public.invites where email = listed.email;
    return '{"result": "removed"}'::jsonb;
  elsif listed.welcome_tried > now() - interval '1 minute' or (coalesce(listed.welcome, '') = '' and listed.welcome_tries < 5) then
    return '{"result": "soon"}'::jsonb;
  end if;
  update public.invites set welcome = '' where email = listed.email;
  return '{"result": "again"}'::jsonb;
end;
$$;

revoke execute on function public.owner_invite(text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.owner_invite(text, text, text) to authenticated;
revoke execute on function public.is_owner() from public, anon, authenticated, service_role;
revoke execute on function public.am_owner() from public, anon, authenticated, service_role;
revoke execute on function public.owner_activity() from public, anon, authenticated, service_role;
grant execute on function public.am_owner() to authenticated;
grant execute on function public.owner_activity() to authenticated;
