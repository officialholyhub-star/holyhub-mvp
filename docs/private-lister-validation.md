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
