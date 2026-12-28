-- Checks supabase/welcome.sql on the real database, changing nothing and
-- emailing nobody: paste "begin;", welcome.sql, then this. It always stops
-- with an error whose text is the results, which also undoes it all (the
-- requests to send are undone too: they only leave once saved).
do $t$
declare
  out text := '';
  n int;
  before_ int;
  r jsonb;
  w text;
begin
  select count(*) into n from public.invites where coalesce(welcome, '') = '';
  out := out || ' already_listed_waiting=' || n;
  select count(*) into before_ from net.http_request_queue;
  insert into public.invites (email, note) values ('Welcome-Test@example.invalid', 'x');
  select count(*) - before_ into n from net.http_request_queue;
  out := out || ' add_asks=' || n;
  r := public.claim_welcomes();
  out := out || ' claimed=' || (r -> 'people')::text;
  out := out || ' again=' || (public.claim_welcomes() -> 'people')::text;
  perform public.set_welcome('Welcome-Test@example.invalid', 'sent');
  select welcome into w from public.invites where email = 'Welcome-Test@example.invalid';
  out := out || ' says=[' || w || ']';
  select count(*) - before_ into n from net.http_request_queue;
  out := out || ' still_asks=' || n;
  update public.invites set note = 'y' where email = 'Welcome-Test@example.invalid';
  select count(*) - before_ into n from net.http_request_queue;
  out := out || ' note_asks=' || n;
  update public.invites set welcome = null where email = 'Welcome-Test@example.invalid';
  select jsonb_array_length(public.claim_welcomes() -> 'people') into n;
  out := out || ' emptied_claimed=' || n;
  perform public.set_welcome('Welcome-Test@example.invalid', 'failed: validation_failed');
  update public.invites set email = 'welcome-test2@example.invalid' where email = 'Welcome-Test@example.invalid';
  select jsonb_array_length(public.claim_welcomes() -> 'people') into n;
  out := out || ' fixed_claimed=' || n;
  update public.invites set welcome_tries = 5, welcome_tried = null where email = 'welcome-test2@example.invalid';
  select jsonb_array_length(public.claim_welcomes() -> 'people') into n;
  out := out || ' after_five=' || n;
  out := out || ' invited=' || public.is_invited('welcome-test2@example.invalid');
  set local role anon;
  begin perform public.claim_welcomes(); out := out || ' anon=ALLOWED'; exception when insufficient_privilege then out := out || ' anon=denied'; end;
  reset role;
  set local role authenticated;
  begin perform public.set_welcome('a', 'b'); out := out || ' tester=ALLOWED'; exception when insufficient_privilege then out := out || ' tester=denied'; end;
  begin perform 1 from public.invites; out := out || ' list=READABLE'; exception when insufficient_privilege then out := out || ' list=denied'; end;
  reset role;
  set local role service_role;
  perform public.claim_welcomes();
  out := out || ' function=allowed';
  reset role;
  out := out || ' retry_job=' || (select count(*) from cron.job where jobname = 'welcome-retry');
  raise exception 'RESULTS%', out;
end;
$t$;
