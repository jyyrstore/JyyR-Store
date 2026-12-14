# Keuangan Dwigital Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an Owner-only Keuangan Dwigital page that reads live provider balance and creates, tracks, and reconciles Dwigital QRIS balance deposits.

**Architecture:** Extend the existing server-side Dwigital client, add a local deposit ledger with idempotent transitions, and handle signed `deposit.updated` webhooks. Express Owner endpoints serve an EJS Owner page; browser code only calls JYYR endpoints and never receives the Dwigital API key.

**Tech Stack:** Node.js 24, Express 5, CommonJS, EJS, PostgreSQL, existing Dwigital REST client, existing HMAC webhook middleware pattern.

**Spec:** `docs/superpowers/specs/2026-12-13-dwigital-finance-design.md`

## Global Constraints

- Owner page and mutating endpoints require authenticated `OWNER` role and CSRF validation.
- Only Production Dwigital credentials may create deposits; never expose API credentials in HTML or browser code.
- Deposit amount is an integer from Rp10.000 through Rp2.000.000; show provider fee and total separately.
- Do not retry `POST /deposits` automatically when the provider result is ambiguous.
- An unresolved `unknown` deposit blocks further deposits until Owner reconciliation is recorded.
- Accept status only from verified webhook/API response, not a browser redirect.
- Tests must mock Dwigital API calls; never create a live deposit in tests.

## Review Focus

- Provider accepted deposit but response timed out before `ref_id`: assert local `unknown` blocks a second provider POST until manual reconciliation.
- Duplicate or out-of-order `deposit.updated`: assert duplicate events have no repeated effects and `paid` cannot regress.
- Non-owner or missing CSRF submits create/reconcile: assert request is rejected before Dwigital API calls.
- Provider reports Development environment or malformed amount fields: assert live deposit creation is refused and no provider mutation occurs.
- Owner enters a reference for manual reconciliation: assert server fetches provider status and refuses mismatched amount/reference before linking it.

---

### Task 1: Extend the Dwigital API client

**Files:**
- Modify: `src/services/dwigital/dwigital.service.js`
- Test: `tests/unit/dwigital-service.test.js`

**Interfaces:**
- Produces: `client.getBalance()`, `client.createDeposit({amount})`, and `client.getDeposit(refId)`.
- The methods return the validated `body.data` object and use the existing `request()` helper.

- [ ] **Step 1: Add client contract tests**

Test exact HTTP method, path, POST body, normalized response shape, invalid reference rejection, and that authorization never appears in returned values or thrown messages.

- [ ] **Step 2: Run the focused tests and confirm they fail**

Run: `node --test tests/unit/dwigital-service.test.js`
Expected: new method tests fail because these methods are not yet exported.

- [ ] **Step 3: Add methods to `createDwigitalClient()`**

Implement GET `/balance`, POST `/deposits` with `{amount}`, and GET `/deposits/{encodedRef}`. Validate non-empty ref IDs and object response data. Keep all calls on the existing authenticated HTTPS request helper.

- [ ] **Step 4: Run the focused client tests**

Run: `node --test tests/unit/dwigital-service.test.js`
Expected: all Dwigital client tests pass.

### Task 2: Add the deposit ledger and finance service

**Files:**
- Create: `database/migrations/069_dwigital_finance.sql`
- Create: `src/repositories/dwigital-finance.repository.js`
- Create: `src/services/dwigital/dwigital-finance.service.js`
- Test: `tests/unit/dwigital-finance.test.js`

**Interfaces:**
- `repository.createDepositAttempt({ownerUserId,idempotencyKey,amount}) -> attempt`
- `repository.attachProviderDeposit(attemptId,providerData) -> attempt`
- `repository.applyDepositStatus({refId,status,eventKey,providerData}) -> {duplicate,updated,deposit}`
- `repository.findUnresolvedDeposit() -> attempt|null`
- `repository.resolveUnknownDeposit({attemptId,ownerUserId,providerRefId?,reason,confirmedNotCreated}) -> attempt`
- `service.getDashboard() -> {balance,environment,refreshedAt,deposits}`
- `service.createDeposit({ownerUserId,idempotencyKey,amount}) -> {deposit,duplicate}`
- `service.refreshDeposit({depositId}) -> provider status + updated deposit`
- `service.reconcileUnknown({attemptId,ownerUserId,input}) -> updated deposit`

- [ ] **Step 1: Write service/repository-facing tests**

Cover minimum/maximum/invalid amounts, idempotent replay, one unresolved unknown lock, timeout preserving `unknown`, duplicate provider responses, status changes, and manual link/no-deposit resolution.

- [ ] **Step 2: Run focused tests and confirm they fail**

Run: `node --test tests/unit/dwigital-finance.test.js`
Expected: tests fail because ledger and service do not exist.

- [ ] **Step 3: Add migration and repository**

Create a private `dwigital_account_deposits` table with unique local idempotency key and nullable unique provider `ref_id`; owner creator; amount, bonus, customer fee, total, status, timestamps; encrypted checkout/QR payload; and reconciliation actor/time/reason. Add a separate webhook-event dedup table keyed by SHA-256 event key. Add transaction/advisory-lock logic so concurrent requests cannot bypass an unresolved unknown attempt. Keep RLS enabled and revoke browser roles.

- [ ] **Step 4: Implement the finance service**

Require `DWIGITAL_API_KEY` to be Production for deposit creation. Create the local attempt before provider POST. Save definitive provider results. Convert timeout, network failure, invalid JSON, or persistence ambiguity after POST into a locked `unknown` state; never POST again for that attempt. Validate provider status/reference/amounts. Manual reference reconciliation calls `getDeposit(refId)` and requires matching amount before linking; manual not-created resolution requires a non-empty reason and stores Owner/time/reason.

- [ ] **Step 5: Run focused tests**

Run: `node --test tests/unit/dwigital-finance.test.js`
Expected: service and ledger behavior tests pass with fake client/repository dependencies.

### Task 3: Process signed Dwigital deposit webhooks

**Files:**
- Modify: `src/services/dwigital/purchase.service.js`
- Modify: `src/routes/index.js`
- Test: `tests/unit/dwigital-finance.test.js`
- Test: `tests/unit/dwigital-service.test.js`

**Interfaces:**
- Produces: `dwigitalFinance.processDepositWebhook(event,{eventKey}) -> {accepted,duplicate,updated}`.

- [ ] **Step 1: Add webhook processing tests**

Test valid deposit updates, unknown reference, environment mismatch, duplicate event, amount/reference mismatch, out-of-order states, and that order events continue through the existing order handler.

- [ ] **Step 2: Run focused webhook tests and confirm they fail**

Run: `node --test tests/unit/dwigital-finance.test.js`
Expected: new deposit event tests fail before routing is implemented.

- [ ] **Step 3: Dispatch `deposit.updated` after existing HMAC verification**

In `createDwigitalWebhookRouter`, preserve raw-body signature validation and event hashing. Route `deposit.updated` to the finance service/repository; keep `order.updated` on `processSupplierUpdate` and keep unsupported/test events safely acknowledged as designed.

- [ ] **Step 4: Persist event dedup and guarded state transitions**

Use a transaction to record the event key and lock the matching deposit row. Verify production environment, exact `ref_id`, and stored amount. Ignore repeated events and prevent a previously `paid` row from regressing; a verified `paid` event can settle an older local state. Never retain arbitrary webhook payloads or log QR strings.

- [ ] **Step 5: Run focused tests**

Run: `node --test tests/unit/dwigital-finance.test.js tests/unit/dwigital-service.test.js`
Expected: duplicate/out-of-order webhooks are safe and existing order webhook tests pass.

### Task 4: Add Owner page and protected server endpoints

**Files:**
- Create: `src/controllers/dwigital-finance.controller.js`
- Modify: `src/controllers/page.controller.js`
- Modify: `src/routes/index.js`
- Modify: `views/partials/sidebar.ejs`
- Modify: `views/owner/index.ejs`
- Create: `views/owner/dwigital-finance.ejs`
- Test: `tests/security/dwigital-finance.test.js`

**Interfaces:**
- Page: `GET /owner/dwigital-finance` renders `ownerSection='dwigital-finance'` with live balance when available and local deposit ledger if not.
- Owner API: `GET /api/owner/dwigital-finance`, `POST /api/owner/dwigital-finance/deposits`, `GET /api/owner/dwigital-finance/deposits/:id/status`, and `POST /api/owner/dwigital-finance/deposits/:id/reconcile`.
- POST body: create `{amount,idempotencyKey}`; reconcile either `{providerRefId,reason}` or `{confirmedNotCreated:true,reason}`.

- [ ] **Step 1: Add security/contract route tests**

Assert page/API Owner protection, CSRF on mutating calls, amount validation and provider status data never reaches routes without validation. Use dependency stubs; no live API calls.

- [ ] **Step 2: Run route tests and confirm they fail**

Run: `node --test tests/security/dwigital-finance.test.js`
Expected: new routes and page are absent.

- [ ] **Step 3: Add Owner page loading and API handlers**

Use the existing `requireAuth` + `requireOwner` router, existing CSRF middleware, and sensitive rate limiter for deposit creation/reconciliation. Map domain errors to existing response conventions. For initial SSR, render local history even if `GET /balance` fails and display a non-secret connection error state.

- [ ] **Step 4: Add Owner navigation and page template**

Add **Keuangan Dwigital** beside **Keuangan Sprintpedia**. Render live balance/environment/tier/daily spend, last refresh, deposit form, active/unknown/paid history, checkout link, QR text, provider fee and total, expiry, and explicit unknown reconciliation controls. Escape all provider text and never serialize credentials.

- [ ] **Step 5: Run route/security tests**

Run: `node --test tests/security/dwigital-finance.test.js`
Expected: non-owner/CSRF-invalid requests fail and Owner requests follow the validated service path.

### Task 5: Add page interactions and styling

**Files:**
- Modify: `public/js/pages.js`
- Modify: `public/css/pages.css`
- Test: `tests/integration/dwigital-finance-page.test.js`

**Interfaces:**
- Page root: `[data-owner-dwigital-finance]`.
- Browser calls only `/api/owner/dwigital-finance*`; it never calls Dwigital directly.

- [ ] **Step 1: Add rendered-page contract tests**

Test expected page root, amount constraints, checkout and QR display regions, CSRF-backed app API usage, refresh/status controls, and no Dwigital API key or external QR service reference.

- [ ] **Step 2: Run focused page tests and confirm they fail**

Run: `node --test tests/integration/dwigital-finance-page.test.js`
Expected: page markup and interaction hooks are absent.

- [ ] **Step 3: Implement browser interactions**

Disable submit while pending, reuse a stable idempotency key for the same amount until the server returns a result, refresh balance/status on explicit user action, open Dwigital `checkout_url` safely in a new tab, and copy `qr_string`. Unknown state must keep top up disabled and guide Owner through the two server-side reconciliation paths.

- [ ] **Step 4: Add responsive styles**

Reuse Owner finance panel and form tokens in `pages.css`; provide visible focus, loading, error, disabled, and unknown-state styling for desktop and mobile.

- [ ] **Step 5: Run focused page tests**

Run: `node --test tests/integration/dwigital-finance-page.test.js`
Expected: required markup and browser API contracts pass.

### Task 6: Full verification

**Files:**
- No new production files; update tests/docs only if verification exposes a contract gap.

- [ ] Run `npm test` and confirm all tests pass.
- [ ] Run `npm run lint` and confirm zero warnings/errors.
- [ ] Run `npm run build` and confirm the structure/security checks pass.
- [ ] Run `git diff --check` and confirm no whitespace errors.
- [ ] Start the app with mocked/test credentials only, inspect `/owner/dwigital-finance` as Owner and a non-Owner, and test mocked webhook/status responses. Do not create a live provider deposit or deploy.
