-- The welcome email: adding someone to `invites` sends it by itself.
--
-- Run once in the SQL Editor, after members.sql and discord.sql (safe to run
-- again). The words are in Authentication > Emails > Invite user, kept here
-- in email/invite.html. The Edge Function discord-connect does the sending.
--
-- In Table Editor > invites, the `welcome` column says what happened:
--   empty         on its way (it tries again for about an hour)
--   sent ...      it went out that day
--   already ...   they have signed in before, so there was nothing to send
--   failed ...    it couldn't be sent: check the address
-- To send it again, empty that cell. Fixing a wrong address sends it too.

-- Everyone already on the list when this is first run is left alone.
alter table public.invites add column if not exists welcome text default 'not sent: added before this was automatic';
alter table public.invites alter column welcome set default '';
alter table public.invites add column if not exists welcome_tries int not null default 0;
alter table public.invites add column if not exists welcome_tried timestamptz;

create or replace function public.invite_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if lower(btrim(new.email)) <> lower(btrim(old.email)) then
    new.welcome := '';
  end if;
  if coalesce(new.welcome, '') = '' then
    new.welcome_tries := 0;
    new.welcome_tried := null;
  end if;
  return new;
end;
$$;
drop trigger if exists invite_changed on public.invites;
create trigger invite_changed before update of email, welcome on public.invites
for each row execute function public.invite_changed();

-- Whatever goes wrong here, the person is still on the list.
create or replace function public.invite_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(new.welcome, '') = '' then
    perform public.discord_call('welcome');
  end if;
  return null;
exception when others then
  raise warning 'the invite was saved, but the welcome email was not asked for: %', sqlstate;
  return null;
end;
$$;
drop trigger if exists invite_added on public.invites;
create trigger invite_added after insert or update of email, welcome on public.invites
for each row execute function public.invite_added();

-- ---------- called only by the Edge Function ----------

-- Who still needs one. Each is handed out once, then not for 10 minutes, so
-- two calls at the same time can't send it twice.
create or replace function public.claim_welcomes()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  found_ jsonb;
begin
  with mine as (
    select i.email from public.invites as i
    where coalesce(i.welcome, '') = '' and i.welcome_tries < 5
      and (i.welcome_tried is null or i.welcome_tried < now() - interval '10 minutes')
    order by i.invited, i.email
    limit 5
    for update skip locked
  ), taken as (
    update public.invites as i set welcome_tries = i.welcome_tries + 1, welcome_tried = now()
    from mine where i.email = mine.email
    returning i.email, i.welcome_tries
  )
  select coalesce(jsonb_agg(jsonb_build_object('email', t.email, 'last', t.welcome_tries >= 5)), '[]'::jsonb) into found_ from taken as t;
  return jsonb_build_object('people', found_);
end;
$$;

create or replace function public.set_welcome(address text, result text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.invites set welcome = case when result = 'sent' then 'sent ' || current_date else left(result, 200) end
  where email = address and coalesce(welcome, '') = '';
  return '{}'::jsonb;
end;
$$;

-- Try again for the ones that didn't go. Does nothing when none are waiting.
select cron.schedule('welcome-retry', '*/12 * * * *', $$
  select public.discord_call('welcome')
  where exists (select 1 from public.invites as i where coalesce(i.welcome, '') = '' and i.welcome_tries < 5)
$$);

revoke execute on function public.invite_changed() from public, anon, authenticated, service_role;
revoke execute on function public.invite_added() from public, anon, authenticated, service_role;
revoke execute on function public.claim_welcomes() from public, anon, authenticated, service_role;
revoke execute on function public.set_welcome(text, text) from public, anon, authenticated, service_role;
grant execute on function public.claim_welcomes() to service_role;
grant execute on function public.set_welcome(text, text) to service_role;
