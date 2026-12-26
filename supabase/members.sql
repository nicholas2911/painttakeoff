-- Who has an account, and which tools they get.
--
-- Run once in the project's SQL Editor (safe to run again), then turn on
-- Authentication > Hooks > Customize Access Token with public.tool_pass.
-- After that, everything is done by hand in Table Editor > members and invites:
--   * untick a tool to take it away, tick it to give it
--   * invites: one row per email that may sign in. Add a row to invite
--     someone; delete it to stop them (also turn on Authentication > Hooks >
--     Before User Created with public.only_invited)
--   * ends_on: their last day (empty = no end)
--   * last_used: the last time their app was online
-- A change reaches their app the next time it is opened online more than an
-- hour after its last check, or within 6 hours if it is left open. They then
-- restart the app to use it.

create table if not exists public.members (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  name text not null default '',
  company text not null default '',
  last_used timestamptz not null default now(),
  joined timestamptz not null default now(),
  ends_on date,
  -- Beta: a new account gets every tool. When tools are paid for, change
  -- these defaults to false.
  paint boolean not null default true,
  walls boolean not null default true,
  flooring boolean not null default true,
  gc boolean not null default true,
  exterior boolean not null default true,
  electrical boolean not null default true,
  plumbing boolean not null default true,
  concrete boolean not null default true,
  hvac boolean not null default true,
  note text not null default ''
);

-- Who may sign in. Capitals and stray spaces don't matter.
create table if not exists public.invites (
  email text primary key,
  note text not null default '',
  invited date not null default current_date
);

-- Locked to everyone but the project's owner: no policies, and no access for
-- the app's public key. People learn their own tools from their pass only.
alter table public.members enable row level security;
alter table public.invites enable row level security;
revoke all on table public.members from anon, authenticated;
revoke all on table public.invites from anon, authenticated;

create or replace function public.is_invited(address text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.invites as i
    where lower(btrim(i.email)) = lower(btrim(address)) and btrim(address) <> ''
  );
$$;

-- Runs before an account is made (so before any code is emailed): refuses an
-- email that isn't on the list. The app looks for the words not_invited.
create or replace function public.only_invited(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.is_invited(event -> 'user' ->> 'email') then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'not_invited'));
end;
$$;

-- Runs each time the server signs someone in or renews their sign-in: notes
-- that they were here, and writes their tools into the signed token.
create or replace function public.tool_pass(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  claims jsonb := event -> 'claims';
  about jsonb := coalesce(claims -> 'user_metadata', '{}'::jsonb);
  m public.members;
  tools text[];
begin
  insert into public.members as t (id, email, name, company)
  values (
    (event ->> 'user_id')::uuid,
    coalesce(claims ->> 'email', ''),
    left(btrim(coalesce(about ->> 'name', '')), 200),
    left(btrim(coalesce(about ->> 'company', '')), 200)
  )
  on conflict (id) do update set
    email = excluded.email,
    name = coalesce(nullif(excluded.name, ''), t.name),
    company = coalesce(nullif(excluded.company, ''), t.company),
    last_used = now()
  returning * into m;

  tools := array_remove(array[
    case when m.paint then 'paint' end,
    case when m.walls then 'walls' end,
    case when m.flooring then 'flooring' end,
    case when m.gc then 'gc' end,
    case when m.exterior then 'exterior' end,
    case when m.electrical then 'electrical' end,
    case when m.plumbing then 'plumbing' end,
    case when m.concrete then 'concrete' end,
    case when m.hvac then 'hvac' end
  ], null);
  -- Taken off the invite list: no tools, so their app stops at sign-in.
  if not public.is_invited(claims ->> 'email') then
    tools := '{}';
  end if;

  return jsonb_build_object(
    'claims',
    claims || jsonb_build_object('app_tools', to_jsonb(tools), 'app_ends', m.ends_on)
  );
end;
$$;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.tool_pass(jsonb) to supabase_auth_admin;
revoke execute on function public.tool_pass(jsonb) from public, anon, authenticated;
grant execute on function public.only_invited(jsonb) to supabase_auth_admin;
revoke execute on function public.only_invited(jsonb) from public, anon, authenticated;
revoke execute on function public.is_invited(text) from public, anon, authenticated;
