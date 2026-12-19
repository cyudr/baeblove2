-- BaeLove: the every-minute check for web push reminders (optional).
-- See INSTALL-AND-USE.md, section 4. Not part of schema.sql, because it needs your own values.
--
-- Run it in the Supabase SQL Editor AFTER the push keys are in Vercel and the app is redeployed.
-- It changes no table: it only adds one scheduled job that calls the app once a minute.
-- Safe to run again: an earlier copy of the job is removed first, so it is never scheduled twice.
--
-- Before running, replace the two values in capitals:
--   YOUR-APP-ADDRESS   the address of the live app, for example baeblove.vercel.app
--   YOUR-CRON-SECRET   the same value you saved in Vercel as PUSH_CRON_SECRET

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'baelove-push-run';

select cron.schedule(
  'baelove-push-run',
  '* * * * *',
  $job$
  select net.http_post(
    url := 'https://YOUR-APP-ADDRESS/api/push-run',
    headers := '{"Content-Type": "application/json", "x-cron-secret": "YOUR-CRON-SECRET"}'::jsonb,
    body := '{}'::jsonb
  );
  $job$
);

-- To stop the reminders check later:
--   select cron.unschedule(jobid) from cron.job where jobname = 'baelove-push-run';
