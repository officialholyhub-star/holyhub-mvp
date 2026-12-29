# Private lister staging gate

Base commit `9441f38`. Keep the preview inaccessible until the controls in
[privacy-staging.md](privacy-staging.md) are met. The read-only baseline, history
and bucket checks passed on 29 December 2026. They expire when staging changes.

## Before any write

- Verify the staging project in the provider console. Freeze writers, workers,
  callbacks and public access. Repeat the read-only preflight.
- Require the encrypted backup, isolated restore evidence, restricted manifest
  and independent recovery coverage for all 23 legacy objects in the base plan.
- Rehearse fresh and staging-model runs including rollback in isolation. Follow
  the original nine-file sequence and checksums exactly. Never replay C13 or
  activate terms. Reconcile the expected 50 history entries before moving on.
- The separate [pilot SQL proposal](private-lister-staging.sql) is outside
  that sequence. Require separate approval, a verified recovery point, isolated
  rehearsal, migration identifier and ledger plan before applying it. Keep the
  preview blocked if any check fails. Rehearse rollback before commit and verify
  the original 50-entry state. After commit use the base plan's recovery and
  closure reconciliation procedure with the appropriate recovery point.
- Verify grants and RLS through PostgREST, including the active-session policy
  and denial to anonymous, closed, underage and non-lister sessions. Verify
  no exposure through views, exports, logs or public seller details. Review
  address retention on account closure before using personal information.

## Synthetic acceptance checks

Use only a login-protected staging preview with restricted callbacks and no
Stripe, mail or worker credentials. Complete the base plan's hosted checks.
Use distinct browser profiles A and B and a signed-out window.

1. Register two synthetic adults. Apply, acknowledge the terms process and
   approve each with an MFA administrator. Check the welcome screen, prefilled
   questions, saved dispatch choices and independent progress after sign-in.
2. Choose business reuse for A and a separate address for B. Edit A's business
   address and confirm reuse follows it. Change B to reuse and verify the old
   separate fields are null. Restore B's synthetic separate choice.
3. Attempt both directions of foreign reads, inserts, updates and owner changes
   through the API. Verify no data returned or changed. Inspect product and
   storefront responses for the separate address. Never expose it to shoppers.
4. Keep unapproved terms waiting. Test version binding only with approved active
   terms or isolated fixtures. Skip Stripe. Save and reopen a draft and logo per
   account, including a CSV draft. Verify no free slots consumed.
5. Test both directions of draft read/edit, image attachment, direct Storage
   download and preview URL access. Owners succeed, foreign and anonymous
   requests return no private data. Check MFA administrator access separately.
6. Verify checkout, forged publication, admin approval, direct product writes
   requesting publication and legacy image changes cannot succeed. Confirm the
   original object manifest is unchanged without deleting any uploads.
7. Record redacted results. Keep the preview closed pending explicit review.

## Approval record for staging only

No execution authorised. Require two separate decisions. Stop on any failed
check. Do not use a blanket migration push.

### A · PR #13 baseline, 41 to 50 ledger entries

Use the [pinned checksums](../tests/privacy/pending.sha256) and the exact
transaction procedure in [privacy staging](privacy-staging.md). Set the lock
timeout to 5 seconds. In order:

1. 20261019105706_c11_guarded_payments.sql
2. 20261020112737_a110_c11_rpc_execute_permissions.sql
3. 20261020195527_a113_holyhub_processing_fee_credits.sql
4. 20261023144733_a138_processing_fee_responsibility.sql
5. 20261024073605_c12_delivery_territory.sql
6. 20261216144515_a242_stripe_connect_status.sql
7. 20261227000100_bind_lister_terms_acceptance.sql
8. 20261228000100_privacy_access.sql
9. 20261228000200_account_closure.sql

Reconcile the nine versions only after successful commit. Before phase B,
verify all 50 entries and create and restore-test a new encrypted recovery
point at this boundary. Reconfirm isolation and the restricted media manifest.

### B · Separate pilot proposal, 50 to 51 ledger entries

Reserve version **20261229000100** for [private_lister_staging](private-lister-staging.sql).
The reviewed SQL file is outside the auto-applied migration directory.

SHA-256 cfaa58633b8594add01729ab5ff7ed3f3ec63124c0608a572d0fd94dd4a0ae79

Check for a version or object collision again before approval. Require isolated
rehearsal on the 50-entry model. Use the same lock timeout. In a single postgres
session run the file through its last policy, withholding the final COMMIT.
Verify the owner-only policy, effective grants, trigger and three Storage
policies, unchanged legacy manifest and no payment changes. Rehearse ROLLBACK
and confirm the new table, trigger, function and policies all disappear.
Any failure before commit requires ROLLBACK. With separate approval, commit
only after these checks, record this one version and checksum, verify 51
entries and reload the API schema cache. On interruption reconcile schema and
ledger before retrying. Post-commit recovery requires the verified phase A
snapshot plus the closure and object reconciliation in the base plan.

### Review findings to resolve before B

- The foreign key depends on the existing legal profile. The active-account
  function arrives in phase A. Owner, adult and lister checks cover both read
  and write. Test direct REST upserts and denials with real staging sessions.
  Privileged roles bypass RLS. Confirm default grants and restrict service access.
- Closing an account blocks owner access but does not delete the legal profile
  or separate returns address. Agree retention before collecting real data.
- The trigger applies to every product insert and update, including admin and privileged
  updates to non-drafts. The Storage policies also deny temporary private
  upload cleanup. Confirm these restrictions and orphan handling for staging.
  They do not hide existing public objects or block privileged storage clients.
