# Environment

Documents runtime configuration principles. Environment names are declared in `.env.example`; the actual `.env` is intentionally empty. Secrets must be injected through secure environment configuration.

## Scheduled jobs

Supabase `pg_cron` invokes the protected production cron routes every five minutes through `pg_net`. The `DB_CRON_SECRET` production environment variable must match the `jyyr_cron_secret` stored in Supabase Vault. GitHub Actions retains `workflow_dispatch` for controlled manual runs and no longer owns the recurring schedule.

## Sprintpedia API v1

`SPRINTPEDIA_SECRET_KEY` and `SPRINTPEDIA_API_KEY` are server-only. Read-only checks against `/api/profile` and `/api/services` verified `application/x-www-form-urlencoded`; the JSON attempt returned an empty response body. Set `SPRINTPEDIA_REQUEST_CONTENT_TYPE=application/x-www-form-urlencoded`. A catalog sync retrieved 1,298 active services. `SPRINTPEDIA_SYNC_INTERVAL_MINUTES` controls catalog refresh and is bounded by the sync job. The scheduled job refreshes the catalog when due; quote and checkout requests also attempt that same lease-protected sync when the stored catalog is stale, then recheck freshness before using prices.

The API integration uses `POST https://sprintpedia.id/api/{profile,services,order,status,refill,refill_status,cancel}`. It does not use Sprintpedia deposit endpoints. The `price` field is verified as rupiah per 1,000 quantity (`per_1000`) by comparing every ID and price on `/api/services` with the official `/page/price_list` label `HARGA/1000`: 1,299 of 1,299 rows matched, across 1,226 `primary` and 73 `custom_comments` services. Checkout remains gated because the live `/api/order` behavior, payment integration, Partial/Error policy, refill eligibility, and safe reconciliation after an uncertain create-order timeout are not yet verified.

Supplier cost is calculated with integer arithmetic as `ceil(price_per_1000 * quantity / 1000)` rupiah. The configured owner margin is then added once per local order. Wallet quote fees are zero; BuatQris uses the existing buyer-borne `fee_by` setting and any provider fee is shown by that provider. Customer-facing quotes are simulations until checkout is enabled.

Sprintpedia order and payment gates default to disabled. `SPRINTPEDIA_BALANCE_VERIFIED`, `SPRINTPEDIA_BALANCE_RESERVATION_VERIFIED`, and `SPRINTPEDIA_BUATQRIS_ENABLED` are additional explicit readiness gates; a profile balance preflight does not reserve provider funds, so balance reservation must not be marked verified without an implemented, tested reservation mechanism.
