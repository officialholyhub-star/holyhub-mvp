# HolyHub staging rollout and rollback

Local candidate based on draft PR 12 at de688dced19d2d23c05ecd8e7bb41f23078e659d. No release has been authorised. The only target for this plan is holyhub-stage4-test (ueqwzpuiuidihzhtbmvo) and an access-controlled preview. Keep production, the landing page, DNS, payments, mail delivery and scheduled workers unchanged.

## Evidence and limits

Read-only checks on 27 December 2026 returned 41 migration entries. See privacy-staging-history.tsv. The baseline matched 386 of 387 local catalog entries by name and whitespace-normalised definition or column type/nullability. Staging has an owner/adult or MFA-admin storefront read policy where old source had a public policy. The staging model includes that restriction. Catalog checks do not establish complete grant, data, constraint, Auth or Storage API parity. All three checks in privacy-staging-preflight.sql returned true.

Older numbered baseline files have different identifiers on staging. Never run a blanket push, reset, repair or replay. The parked church table 013 is absent and stays absent. C13 age, mutation, signup, permissions, application and private-image migrations are already recorded. In particular **skip 20261213003430**. Only the uninstalled bound terms change was moved from 20261022162816 to 20261227000100 because C13 previously needed the one-argument function. The local privacy migration restores the adult requirement for writes. Never run both names.

## One rollout sequence after approval

1. Freeze staging changes and public access to its app. Pause all staging writers including worker credentials and callbacks. Record the current app build, migration list and settings. Confirm the target project ID in the provider console. Run docs/privacy-staging-preflight.sql as postgres with the same catalog visibility. Stop on any error, false result, unexpected history, untracked partially installed object or active worker. Verify neither terms migration ID was independently applied.
2. Take an encrypted, restorable staging database backup including Auth, policies and history. Restore-test it in isolation before proceeding. Record the recovery point and verify grants and storage metadata. Inventory the 22 public product files and one public logo by bucket, path, size and checksum in a restricted manifest. Database dumps do not contain file bytes. Verify separate object recovery coverage. Never move, delete, overwrite or change visibility of those 23 objects. Both private buckets start empty. Keep refund-evidence untouched.
3. From this exact commit run `sha256sum -c tests/privacy/pending.sha256`, `tests/privacy/run.sh` and `tests/privacy/run.sh staging-model`. Require success. Review the definer-owned seller view, function owners, default API grants, AAL2 requirement and operator permissions. Keep staging externally inaccessible throughout the migration window.
4. Use the nine files in tests/privacy/pending.txt in this exact order. Use a single postgres maintenance session with stop-on-error and an outer transaction. As in the rollback rehearsal, remove only the seven outer pairs of standalone BEGIN; and COMMIT; lines in the transaction input. Do not edit the files. Set lock timeout to 5 seconds. Do not run the local bootstrap, test fixtures or simulated policy on hosted infrastructure.

|Order|Version|Purpose|
|---|---|---|
|1|20261019105706|C11 guarded payment tables and routines|
|2|20261020112737|Restrict payment RPC execution|
|3|20261020195527|Processing fee credits|
|4|20261023144733|Fee responsibility|
|5|20261024073605|Delivery snapshots and territory|
|6|20261216144515|Stripe Connect status after seller_payment_accounts exists|
|7|20261227000100|Bound terms acceptance without activation|
|8|20261228000100|Session restrictions, seller projection and storage protections|
|9|20261228000200|Closure requests, holds and financial minimisation|

5. Before committing, verify the nine expected changes, no new payment execution grants to browser roles, no active workers, 23 unchanged legacy objects, two private buckets, no extra terms overload, unchanged terms activation and no policy widening. Verify each public RLS table and storage.objects has hh_active_session. Confirm the private schema is unexposed. Roll back on failure. After commit, reconcile only those nine successful versions in the staging migration ledger with the approved migration tool, retaining names and checksums in the change record. If interrupted, inspect actual schema and ledger before any retry. Expected history count is 50. Reload the PostgREST schema cache.
6. Only after database checks, build an isolated, login-protected preview with staging Supabase, its own callback allowlist and no payment, mail or job credentials. Never promote it to the production site. Use synthetic accounts only. Verify the signed-in signup redirect, age checks, administrator AAL1 denial and TOTP AAL2 access. Check actual API reads and writes with a previously issued token after closing each role. Verify customer isolation, two sellers sharing a synthetic order plus an unrelated order, exact seller totals, CSV exclusions, and delivered/cancelled address removal. Test the actual Storage API and preview route for upload, bulk import, logo, cross-owner, anonymous, approved and unpublished cases. Compare the restricted legacy manifest again. Check storefront rendering under the private policy. No public storefront grant is authorised.
7. Exercise the closure procedure below on synthetic users. Confirm old sessions cannot refresh after Auth removal. Record only redacted outcomes. Keep preview private pending explicit review. This plan ends at staging.

## Closure procedure for the authorised operator

- A signed-in user submits DELETE and acknowledgement. The RPC binds to auth.uid() and returns the same ticket on retries. The request is pending until reviewed. Only a trusted database operator can read private.closure_requests. No privileged endpoint is exposed to the browser.
- Match identity through the approved support process. Check disputes, pending transfers, refunds, legal holds, seller listings, seller records and fulfilment outside the app. Do not proceed on ambiguity. Use a non-personal case reference. As postgres call `private.close_reviewed_account(ticket_uuid, case_reference)`. It clears display name, favourites, optional church data and NI interest, records a 30-day deadline and disables authenticated row access. Use Auth administration to revoke sessions and prevent further sign-in. Database restrictions also cover unexpired user tokens. Public information remains accessible anonymously.
- After fulfilment, refund and notification holds clear, call `private.minimize_closed_buyer(ticket_uuid, reason, next_review)`. Pass two nulls for a buyer without transactions. Otherwise require a documented accounting, refund, contract or legal_hold basis and an approved future review date. Never choose a default financial period. Retained transaction references support targeted review after deletion. Review free text, payment-provider records, dispute evidence, exports and backups separately. Financial IDs can still permit relinking via Stripe. Treat these records as pseudonymous.
- For an eligible ordinary buyer use the supported Auth Admin delete operation after minimisation, then confirm the profile is absent, subject is null and auth_removed_at is set. Never delete hosted Auth rows directly. Seller, application, admin and storage-owner cases require separate retention review. Do not override a hold or remove any of the 23 legacy objects. Monitor overdue erase_due_at and review_on daily. Operator review, provider deletion and restoration suppression are not automated.

## Rollback

Before commit, issue ROLLBACK in the same session. Re-run all three read-only preflight checks. The local rollback rehearsal verified disappearance of the new payment, closure and view objects, removal of the restrictive policy and restoration of the original terms RPC.

After commit, immediately isolate the preview and stop all staging writers. Save a restricted incident record of post-snapshot closure requests, removed identities, suppression decisions and any test object paths. Restore the verified pre-change staging recovery point including migration history while access remains blocked. Reconcile any post-snapshot closure or erasure before permitting access. Do not restore an erased account to service. Preserve all storage bytes and compare the legacy manifest. Record any orphaned synthetic uploads for review without automatic cleanup. Verify the original 41 versions, terms signature, three preflight results, service permissions and baseline app compatibility. Leave the vulnerable previous build isolated. If recovery or deletion reconciliation fails, keep the project offline. A code revert by itself cannot undo anonymisation.

## Remaining release gates

Actual GoTrue session revocation, PostgREST grants, hosted object delivery, owner and admin previews, browser flows, ledger reconciliation, recovery and third-party retention require staging evidence. The existing 23 public objects remain publicly retrievable. The private storefront policy can hide public seller information where the application embeds storefront data. A separate decision is required on any public projection. No migration enables live Stripe keys or schedules payments.
