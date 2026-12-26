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

  set local role anon;
  begin perform public.am_owner(); out := out || ' anon_link=ALLOWED'; exception when insufficient_privilege then out := out || ' anon_link=denied'; end;
  begin perform public.owner_activity(); out := out || ' anon=ALLOWED'; exception when insufficient_privilege then out := out || ' anon=denied'; end;
  reset role;
  raise exception 'RESULTS%', out;
end;
$t$;
