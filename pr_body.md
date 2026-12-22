Closes #273
Closes #274
Closes #275
Closes #276

## Summary

This PR adds a headless frontend test harness, bilingual EN/TR copy with an Intl-based formatter module, one accessibility announcer with focus management and an a11y audit, and a resilient request layer with timeouts, retries, idempotency keys and offline handling. It also repairs merge damage on the touched frontend files so typecheck, tests and build pass.

### #273 — Frontend DOM test harness

- Added pinned dev dependencies: `jsdom@25.0.1`, `@testing-library/react@16.3.0`, `@testing-library/dom@10.4.0`, `@testing-library/user-event@14.6.1`, `@sinonjs/fake-timers@11.2.0`.
- Added `frontend/test/harness/`:
  - `register-dom.ts` installs the jsdom globals before tests run.
  - `fakeApi.ts` intercepts `fetch` at the network boundary, records requests, supports path params, status codes, headers, delays and network errors.
  - `fixtures.ts` provides typed fixture builders from `src/api/types.ts`.
  - `fakeWallet.ts` plus the `setWalletAdapterForTests` seam in `src/wallet/index.ts` replace the passkey kit, with `ok`, `cancel` and `fail` modes per call.
  - `render.tsx` wraps router, query client, language and announcer; `cleanupTestClients()` clears query timers after each test.
  - `timers.ts` provides controlled timers; `a11y.ts` provides the accessibility audit.
- Added DOM tests in `frontend/test/dom/`:
  - `components.test.tsx`: lock button states and retry timer, state labels in EN/TR, deposit pill, slot chip, countdown threshold announcements and document language.
  - `flows.test.tsx`: hold + lock, cancelled passkey, expired hold, open and withdraw a dispute, provider release, admin resolve.
  - `pages-a11y.test.tsx`: accessibility audit for booking, my bookings, panel bookings, apply and admin resolutions, plus filter sheet focus trap and restore.
- Updated `frontend/package.json`'s `test` script to run unit, i18n and DOM tests; root `npm test` reaches it through workspaces.
- Added a README section that explains the harness and how to write a flow test.

### #274 — EN/TR catalogues and Intl formatters

- Added `frontend/src/i18n/`: `messages.ts` (EN + TR catalogues with typed keys), `catalogue.ts` (detection, storage, interpolation, plurals), `format.ts` (`createFormatters`: number, date, time, dateTime, duration, relative, honouring the shop timezone), `I18nProvider.tsx` and `apiErrors.ts`.
- Added a language selector to the top bar; `document.documentElement.lang` follows the active locale and the choice is stored.
- Migrated shared components and time/session helpers to the catalogues: `StateLabel`, `DepositPill`, `SlotChip`, `Countdown`, `LockButton`, `WalletAddressConfirm`, `FilterSheet`, `BookingCard`, `BookingActions`, `EscrowProof`, `lib/time.ts`, `lib/sessionFormat.ts` and `lib/releaseMailto.ts`.
- API errors render from their code with a generic fallback for unknown codes; retry notices are described in the active language.
- Release `mailto:` drafts use the booking language.
- Money parsing accepts both `.` and `,` decimal separators.
- Added tests for catalogue key parity, placeholders, plurals, formatters, EN/TR switching and a bare-literal guard over the migrated components.

### #275 — Announcer, focus management and accessibility

- Added one `AnnouncerProvider` owning the polite (`role=status`) and assertive (`role=alert`) visually hidden live regions; duplicate messages are replaced, not repeated.
- Added `useFocusTrap` (Tab cycling, Escape, restore opener focus); `WalletAddressConfirm` and `FilterSheet` use it and are labelled by their visible headings.
- Countdown announces thresholds (6h, 1h, 15m, ended) and hold end once, not every tick.
- Booking flow, dispute steps, provider release, admin resolution and cash-out notices announce once; focus moves to the relevant step heading and returns to a stable place after actions.
- Removed flow `aria-live`/`role=alert` duplicates from the migrated components and the fixed "Connection dropped. Your deposit is untouched." sentence.
- Form labels and error association were audited; ApplyPage fields now use `aria-invalid` and `aria-describedby`, and the booking dispute note has a real label.
- State labels, deposit pill and slot chips carry text, not colour alone.
- Added flow assertions for focus and announced text.

### #276 — Request layer

- Rewrote `frontend/src/api/client.ts` with:
  - a 15s default timeout and `AbortSignal` support (queries pass the signal, so they cancel on unmount);
  - failure classes: `not-sent`, `unknown-outcome`, `refused` with server code, and `unavailable`;
  - GET retry with backoff on network errors and 502/503/504, honouring `Retry-After`;
  - an idempotency key per state-changing action, reused on retries;
  - unknown-outcome mutation retry with the same key;
  - collapsing of identical in-flight POSTs;
  - 429 handling that waits `Retry-After`, notifies the UI with a retry notice, then retries once;
  - an offline GET queue that resumes on the `online` event.
- Query retry configuration in `main.tsx` uses the new failure helpers.
- Added `frontend/test/api-client.test.ts` covering timeouts, aborts, failure classes, retries, `Retry-After`, idempotency, duplicate POST collapse, offline POST, 429 waiting, proxy HTML responses, downloads and offline GET resumption.

### Baseline repairs in touched frontend files

Merge damage on `main` prevented frontend typecheck, tests and build from running. Repaired the affected files touched by these issues (syntax errors, duplicate declarations/hooks, missing state/imports, provider profile fields, filter rail props, hooks parameter shapes, `useUpdateProviderAvailability` input, `BookingPage` hook ordering, `TryAmount` conditional hook). These repairs are part of this PR because the new tests and flows exercise them.

## Checks run

- `npm run -w frontend typecheck` — pass.
- `npm run -w frontend test` — 101 tests pass, 0 fail.
- `npm run -w frontend build` — pass.
- `npm run -w scripts typecheck` — pass.
- `npm run -w backend typecheck` — fails on pre-existing merge damage outside this branch's frontend scope (`src/app.ts`, `src/auth/passkey.ts`, `src/db/schema.ts`, `src/services/profile.ts`, `src/services/localDeposit.ts` and backend tests). Not changed in this PR.
- Root `npm test` cannot finish in this environment because `cargo` is not installed for `contracts:test`.

🤖 Generated with Codebuff
Co-Authored-By: Codebuff <noreply@codebuff.com>
