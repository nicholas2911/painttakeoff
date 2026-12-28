-- Checks supabase/owner.sql on the real database, changing nothing: paste
-- owner.sql then this, between begin; and rollback; (see the end). It always
-- stops with an error whose text is the results, which also undoes it all.
do $t$
declare
  out text := '';
  me uuid;
  r jsonb;
  n int;
begin
  select id into me from public.members order by joined limit 1;
  delete from public.owners where member is not null;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', me, 'role', 'authenticated')::text, true);

  set local role authenticated;
  out := out || ' tester_link=' || (public.am_owner() ->> 'owner');
  begin perform public.owner_activity(); out := out || ' tester=ALLOWED'; exception when sqlstate 'PT403' then out := out || ' tester=refused'; end;
  begin perform 1 from public.owners; out := out || ' table=READABLE'; exception when insufficient_privilege then out := out || ' table=denied'; end;
  begin insert into public.owners values (me); out := out || ' join=ALLOWED'; exception when insufficient_privilege then out := out || ' join=denied'; end;
  begin perform public.is_owner(); out := out || ' is_owner=ALLOWED'; exception when insufficient_privilege then out := out || ' is_owner=denied'; end;
  reset role;

  insert into public.owners values (me);
  insert into public.invites (email) values ('owner-test@example.invalid');
  -- The trigger would open a real ticket.
  alter table public.reports disable trigger report_filed;
  -- Own ids: numbers taken from the counter are not given back by the undo.
  insert into public.reports (id, key, member, kind, message, status, closed)
  overriding system value
  select 1000000000 + g, gen_random_uuid(), me, 'idea', 'old ' || g, 'closed', now() from generate_series(1, 150) as g;
  insert into public.reports (id, key, member, kind, message) overriding system value values (1000000999, gen_random_uuid(), me, 'broken', 'open one');
  set local role authenticated;
  out := out || ' owner_link=' || (public.am_owner() ->> 'owner');
  r := public.owner_activity();
  reset role;
  select count(*) into n from public.members;
  out := out || ' people=' || (jsonb_array_length(r -> 'people') = n)
    || ' marked=' || (select count(*) = 1 from jsonb_array_elements(r -> 'people') as p where (p ->> 'owner')::boolean)
    || ' tools=' || (r -> 'people' -> 0 -> 'tools')::text
    || ' waiting=' || (r -> 'waiting' @> '[{"email": "owner-test@example.invalid"}]')
    || ' open_first=' || (r -> 'reports' -> 0 ->> 'message')
    || ' all_open=' || ((select count(*) from jsonb_array_elements(r -> 'reports') as x where (x ->> 'open')::boolean) = (select count(*) from public.reports where closed is null and status in ('new', 'fixing')))
    || ' closed=' || (select count(*) from jsonb_array_elements(r -> 'reports') as x where not (x ->> 'open')::boolean)
    || ' keys=' || (select string_agg(k, ',' order by k) from jsonb_object_keys(r) as k);

  -- The invite box. Its emails are undone too: they only leave once saved.
  out := out || ' waiting_says=' || (select string_agg(k, ',' order by k) from jsonb_object_keys(r -> 'waiting' -> 0) as k);
  delete from public.invites where email = 'owner-test@example.invalid';
  set local role authenticated;
  out := out || ' add=' || (public.owner_invite('add', '  Owner-Test@Example.invalid ', ' Kim, painter ') ->> 'result')
    || ' twice=' || (public.owner_invite('add', 'owner-test@example.invalid') ->> 'result')
    || ' bad=' || (public.owner_invite('add', 'nope') ->> 'result') || '/' || (public.owner_invite('add', 'a@b.ca, c@d.ca') ->> 'result') || '/' || (public.owner_invite('add', null) ->> 'result')
    || ' again_now=' || (public.owner_invite('again', 'owner-test@example.invalid') ->> 'result');
  reset role;
  out := out || ' saved=' || (select i.email || '|' || i.note || '|' || i.welcome from public.invites as i where i.email = 'owner-test@example.invalid');
  update public.invites set welcome = 'sent x' where email = 'owner-test@example.invalid';
  set local role authenticated;
  out := out || ' again=' || (public.owner_invite('again', 'OWNER-test@example.invalid') ->> 'result');
  reset role;
  out := out || ' emptied=' || (select i.welcome = '' from public.invites as i where i.email = 'owner-test@example.invalid');
  select count(*) into n from public.invites;
  set local role authenticated;
  out := out || ' me=' || (public.owner_invite('remove', (select auth.jwt() ->> 'x')) ->> 'result')
    || '/' || (public.owner_invite('remove', r -> 'people' -> 0 ->> 'email') ->> 'result')
    || ' odd_job=' || (public.owner_invite('drop', 'owner-test@example.invalid') ->> 'result')
    || ' remove=' || (public.owner_invite('remove', 'owner-test@example.invalid') ->> 'result')
    || ' gone=' || (public.owner_invite('remove', 'owner-test@example.invalid') ->> 'result');
  reset role;
  out := out || ' only_one_removed=' || (select count(*) = n - 1 from public.invites);
  delete from public.owners where member = me;
  set local role authenticated;
  begin perform public.owner_invite('add', 'x@example.invalid'); out := out || ' tester_invites=ALLOWED'; exception when sqlstate 'PT403' then out := out || ' tester_invites=refused'; end;
  reset role;

  set local role anon;
  begin perform public.owner_invite('add', 'x@example.invalid'); out := out || ' anon_invites=ALLOWED'; exception when insufficient_privilege then out := out || ' anon_invites=denied'; end;
  begin perform public.am_owner(); out := out || ' anon_link=ALLOWED'; exception when insufficient_privilege then out := out || ' anon_link=denied'; end;
  begin perform public.owner_activity(); out := out || ' anon=ALLOWED'; exception when insufficient_privilege then out := out || ' anon=denied'; end;
  reset role;
  raise exception 'RESULTS%', out;
end;
$t$;
