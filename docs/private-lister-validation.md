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

Use only the [separate invitation-only site](pilot-operations.md) after phase C with no
Stripe, mail or worker credentials. Complete the base plan's hosted checks.
Use distinct browser profiles A and B and a signed-out window.

1. Use two invited synthetic adult accounts. Apply, acknowledge the terms process and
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

No execution authorised. Require separate decisions for A, B and [C](pilot-operations.md). Stop on any failed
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

SHA-256 e64bb04eacdfd001fb77059150c48168263138738b47edf468b06987db2599e5

Require every [phase B preflight](private-lister-preflight.sql) result to be true before approval. Require isolated
rehearsal on the 50-entry model. Use the same lock timeout. In a single postgres
session run the file through its last policy, withholding the final COMMIT.
Verify the owner-only policy, effective grants, triggers and five Storage
policies, unchanged legacy manifest and no payment changes. Rehearse ROLLBACK
and confirm all new objects disappear and the original review trigger returns.
Any failure before commit requires ROLLBACK. With separate approval, commit
only after these checks, record this one version and checksum, verify 51
entries and reload the API schema cache. On interruption reconcile schema and
ledger before retrying. Post-commit recovery requires the verified phase A
snapshot plus the closure and object reconciliation in the base plan.

### Phase B safeguards and remaining hosted checks

- Returns data is owner-only. The service role has no grants on this table.
  A reviewed closure erases the destination in the same transaction. A request
  or suspension alone does not. Restore procedures must replay confirmed
  closures before reopening access. Legal profiles remain separately governed.
- Use a signed-in TOTP AAL2 admin to request changes on another seller's
  pending listing. Only title and description corrections on unpublished
  drafts or rejected items are allowed through the admin edit exception.
  Verify denial of approval, price changes and anonymous or cross-owner reads.
- Browser and CSV cleanup require an owner claim before Storage removal.
  First save permanently protects the path, including later replacements.
  A discarded path cannot be attached or reused. A failed or ambiguous removal
  may leave an orphan. Review privately without automated deletion.
  Keep the service key away from Storage clients. Database owners and privileged
  Storage services remain trusted operators outside browser RLS.
- Local evidence from `bash tests/privacy/pilot.sh` covers the phase B proposal
  and transaction rollback on a synthetic network-isolated PostgreSQL 17 model.
  Real PostgREST, Storage API, MFA, writer isolation, independently held media
  and encrypted database restore evidence are still required. Local key separation
  within one machine does not establish independent custody.
