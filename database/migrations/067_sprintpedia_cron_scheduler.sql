CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $scheduler$
DECLARE
  existing_job record;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM vault.secrets WHERE name='jyyr_cron_secret'
  ) THEN
    RAISE EXCEPTION 'Supabase Vault secret jyyr_cron_secret must be configured before scheduling jobs.';
  END IF;

  FOR existing_job IN
    SELECT jobid FROM cron.job
    WHERE jobname IN (
      'jyyr-payment-expiration',
      'jyyr-payment-and-deposit-reconciliation',
      'jyyr-sprintpedia-balance-wait',
      'jyyr-sprintpedia-balance-sync'
    )
  LOOP
    PERFORM cron.unschedule(existing_job.jobid);
  END LOOP;

  PERFORM cron.schedule(
    'jyyr-payment-expiration',
    '3-59/5 * * * *',
    $job$
      SELECT net.http_get(
        url := 'https://jyyrsh.my.id/api/cron/payment-expiration',
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || (
            SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='jyyr_cron_secret'
          ),
          'Accept', 'application/json'
        ),
        timeout_milliseconds := 60000
      );
    $job$
  );

  PERFORM cron.schedule(
    'jyyr-payment-and-deposit-reconciliation',
    '4-59/5 * * * *',
    $job$
      SELECT net.http_get(
        url := 'https://jyyrsh.my.id/api/cron/expire',
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || (
            SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='jyyr_cron_secret'
          ),
          'Accept', 'application/json'
        ),
        timeout_milliseconds := 60000
      );
    $job$
  );

  PERFORM cron.schedule(
    'jyyr-sprintpedia-balance-wait',
    '0-59/5 * * * *',
    $job$
      SELECT net.http_get(
        url := 'https://jyyrsh.my.id/api/cron/sprintpedia-wallet-timeouts',
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || (
            SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='jyyr_cron_secret'
          ),
          'Accept', 'application/json'
        ),
        timeout_milliseconds := 60000
      );
    $job$
  );

  PERFORM cron.schedule(
    'jyyr-sprintpedia-balance-sync',
    '1-59/5 * * * *',
    $job$
      SELECT net.http_get(
        url := 'https://jyyrsh.my.id/api/cron/sprintpedia-balance-sync',
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || (
            SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='jyyr_cron_secret'
          ),
          'Accept', 'application/json'
        ),
        timeout_milliseconds := 60000
      );
    $job$
  );
END;
$scheduler$;
