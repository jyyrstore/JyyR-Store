# Sprintpedia order lifecycle and readiness

The local order lifecycle is wired through `POST /api/sprintpedia/orders`, the existing `orders`/wallet/payment tables, and the BuatQris webhook. Checkout remains disabled unless orderability, order-request verification, charge verification, and supplier-submission gates are all explicitly enabled. Production gates remain false because `/api/order` request/response behavior, `data.price` charge meaning, Partial/Error settlement, and timeout recovery have not been verified. The read-only profile/services endpoints accept `application/x-www-form-urlencoded`; that does not verify `/api/order` Content-Type. The catalog unit for `services.price` is verified as rupiah per 1,000 quantity; this does not establish the meaning of `order.data.price`.

## Idempotency and payment ordering

1. Validate the selected service against the current server-side catalog and configured display state. For verified `per_1000` rates, calculate supplier cost with integer arithmetic as `ceil(price_per_1000 * quantity / 1000)` rupiah. Add the configured owner margin once per local order and an applicable transaction fee only when the existing payment configuration provides it.
2. Create one local order using the existing order idempotency key. Persist the service ID, target, quantity, retail-price snapshot, supplier-price snapshot, and payment state. Do not accept a client-provided price.
3. For wallet payment, debit the existing wallet ledger atomically with the local order transition. A retry with the same key returns the existing order and cannot debit again.
4. For BuatQris, submit no supplier order when the QR is created. Start fulfillment only after the existing payment verifier/webhook commits the matching payment as paid. Repeated payment callbacks resolve to the same local order.
5. Claim supplier submission once with a compare-and-set state transition and a lease. Commit that claim before making the external request so concurrent workers cannot both create the same supplier order.
6. On a documented success response, persist the returned supplier order ID and returned `price` as the supplier transaction charge snapshot. Never replace the original catalog `price` with a retail price.

## Uncertain supplier submission

Sprintpedia's supplied API contract has no client reference field on `/api/order`, no lookup by local reference, and no documented idempotency key. If the request times out or its response cannot be validated after the request was sent, mark the submission `unknown` and do not call `/api/order` again automatically. The supplied `/api/status` endpoint requires a Sprintpedia order ID, so it cannot resolve an unknown ID by itself. Keep the local payment and order records intact for manual reconciliation through Sprintpedia support/portal; only retry after the previous attempt is known not to have created an order.

Polling may use `/api/status` for known supplier IDs, in batches of at most 100. Map only documented values: `Pending` → `PENDING`, `Processing` → `PROCESSING`, `Partial` → `PARTIAL`, `Error` → `FAILED`, `Success` → `COMPLETED`. Do not convert `Partial` or `Error` into an automatic refund until Sprintpedia supplies its settlement/refund policy.

The existing scheduled profile sync now automatically reconciles a single known accepted supplier order when its persisted before/after profile snapshots match the current profile balance and no other supplier reservation, top-up, or submission overlaps that balance movement. It records the observed balance delta as the debit, updates the financial audit, and lets the same durable cron retry paid orders waiting for provider balance. It does not infer charge semantics from `data.price`.

An order submission with no provider order ID remains ambiguous: the documented `/api/status` endpoint requires that ID, and the provider contract has no lookup by local reference or idempotency key. Such a request cannot be safely reconciled or retried automatically without risking duplicate fulfillment. Keep it held for provider support/portal verification. Likewise, multiple concurrent/outstanding balance movements are not attributed to one order automatically.

The existing `/expire` cron polls known Sprintpedia supplier IDs and reconciles paid local sidecars still in `not_submitted`. Order creation uses a documented field allowlist and preserves the supplier `data.price` text without treating it as a verified local-cost comparison. All automated order tests use mocks.

## Refill and cancel

The catalog's `refill` and `cancel` booleans are provider declarations, not evidence of eligibility for a particular order. Keep those controls unavailable until the provider confirms order-level eligibility and applicable time limits. A successful `/api/cancel` response records an accepted cancellation request only; it does not set the supplier order to canceled. Refill and cancellation must use separately persisted supplier references and their own idempotency/reconciliation rules before they are exposed to customers.
# Sprintpedia contract verification

Read-only requests to `/api/profile` and `/api/services` confirmed that the API accepts `application/x-www-form-urlencoded`; an `application/json` request returned HTTP 200 with an empty body. No supplier order was created. The catalog sync imported 1,298 active services. Thirty-four provider categories were left in the owner review bucket because no platform mapping was recognized.

Follow-up read-only ID comparison found 1,299 unique services in the provider API and 1,299 in the local catalog, with no missing or local-only IDs. The earlier one-service gap is no longer present; there is no missing ID to name from the current snapshots. The canonical sync job reported `skipped` because its persisted sync schedule was not due, so no catalog write or owner display-setting change was made during this follow-up.

Read-only comparison: `POST /api/services` returned 1,299 services. The official public `/page/price_list` contained 1,299 matching service IDs; every API `price` exactly matched the page's `data-idr` value under the `HARGA/1000` label. This included ID 2549 (`primary`, 27000), ID 8 (`primary`, 24375), ID 11 (`custom_comments`, 244400), and ID 3 (`custom_comments`, 4000000). Across the full comparison, 1,226 `primary` and 73 `custom_comments` rows had zero mismatches. No order was created. Thus `price` is stored as integer rupiah per 1,000 quantity (`per_1000`).

The order endpoint's live request behavior, Partial/Error settlement rules, refill eligibility, and timeout recovery are still unverified. Checkout and supplier submission stay gated. Status values can be mapped to local states, but they do not determine a refund.

## BuatQris and fund allocation readiness (2026-11-29)

The official [BuatQris API documentation](https://app.buatqris.site/qriskamu-api.html) documents `api_create_qris` with `amount` and `fee_by=buyer`, and a create response with `transaction_id`, `amount`, and `total_amount`. Its webhook example additionally includes `admin_fee` and `credit_amount`. The documented webhook sample has `amount=10000`, `total_amount=10037`, `admin_fee=200`, and `credit_amount=9800`; therefore neither the fee nor `credit_amount` can safely be inferred from the difference between customer total and requested amount. The API docs describe status lookup by transaction ID and withdrawal initiation/status, but do not document a read-only merchant-balance endpoint. The dashboard separately shows an available balance and a withdrawal UI; no live account settlement or withdrawable balance was checked for this implementation.

The existing BuatQris adapter sends the requested retail `amount`, accepts only a matching response `amount`, validates `total_amount >= amount`, and preserves the response metadata in `payments.raw_reference`. The canonical webhook validates both amount fields against those snapshots before marking an order paid. QRIS fee for customer display/reconciliation is the actual `total_amount - amount`; it is not added to the order amount again. This is API/mock contract coverage only, not proof that a real transaction settles Rp468 to a withdrawable merchant balance.

Sprintpedia's public site describes API ordering and dashboard deposits through bank or pulsa. Its documented API surface represented by the configured client has profile balance, services, order, status, and refill status; it has no documented deposit/top-up endpoint or balance reservation/conditional debit API. A profile read is a snapshot, not a reservation. The app therefore cannot guarantee concurrent/pending checkouts against depletion or transfer Rp936 automatically. No local wallet ledger entry is treated as Sprintpedia funding. Production orderability and all Sprintpedia payment/balance/submission feature gates must remain disabled until a supported reservation/settlement mechanism and provider-side reconciliation evidence exist.

For a paid order whose supplier debit or submission cannot be verified, retain its paid order and supplier submission state for owner reconciliation; never silently retry an ambiguous provider submission. No refund is represented as complete unless an official refund mechanism and its result are available.
