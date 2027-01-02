# HolyHub | First two businesses

**Review only. No permission to deploy, invite or edit the hosted database.** Start from Alea's revision `be77f6e` plus the reviewed integration changes. Use [the existing Netlify project](https://app.netlify.com/projects/bright-otter-98fa94/overview). Avoid creating a second marketplace.

[Alea’s current checklist](../ALEA_FIRST_TWO.md) · [Private registration, recovery and shutdown](private-registration.md)

## Current evidence

- [Both jobs passed at 20e1639](https://github.com/officialholyhub-star/holyhub-mvp/actions/runs/53226668961). There were 463 application passes, zero failures and 113 skips. The build, lint, 23 guest HTTP checks and the isolated PostgreSQL checks passed, including expiry, revocation, interruption, session cutoff, closure and rollback.
- [Disposable Supabase](https://github.com/officialholyhub-star/holyhub-mvp/actions/runs/53226668961/job/164829810370) exercised real local Auth, PostgREST and Storage with synthetic data. Both new sellers redeemed a single-use link under concurrent requests, applied, received approval and used the shop and product autosave actions. Fresh sessions saw saved fields, price, stock, step, logo and photo. Copied image routes and direct downloads denied the other seller. Reset rejected the old password and session and retained the draft. Revoked membership denied data and images. No orders, payment operations, payment records, published products or listing usage appeared. A managed Auth permission issue on the first shop save was fixed by restricting the shop writer to the current eligible seller.
- The test injects the local Supabase client and reviewer identity. It does not test live Netlify routing, real inboxes, operator MFA, automatic browser event timing, physical devices or the hosted project's configuration. The [legal check](../scripts/check-pilot-legal.mjs) is intentionally separate and currently fails on the unapproved draft. Do not use passing CI to approve release.
- [1 January database backup](https://github.com/officialholyhub-star/holyhub-mvp/actions/runs/53129575811) succeeded. The downloaded archive matched GitHub’s digest and the encrypted file matched its packaged checksum. This check did not decrypt or restore this snapshot. Confirm independent custody and separate private Storage coverage before change.

## Earlier checks carried forward

- [Application, shop draft and guest checks](https://github.com/officialholyhub-star/holyhub-mvp/actions/runs/53015132574) passed at commit `4aaed4e`. The build used synthetic configuration. There were 457 application passes, zero failures and 113 skips. Separate synthetic SQL checks include committed drafts read from a new session, two sellers, revocation, simultaneous saves and closure. All 19 signed-out route checks passed.
- [Database regression and rollback checks](https://github.com/officialholyhub-star/holyhub-mvp/actions/runs/53014759214) passed at the earlier integration commit `ef3f041`, including 181 database checks and a synthetic restore. Do not add the suite counts together.
- [The scheduled database restore](https://github.com/officialholyhub-star/holyhub-mvp/actions/runs/53011986794) matched the hosted account IDs, catalogue references and file inventory at review time. File bytes were checked separately in the earlier local recovery. None of these tests signs in on a seller's own device or proves independent recovery key access.

## Before any hosted change

1. Confirm the site, production branch, deployment lock and exact Git revision. Check the real site values against [the build guard](../scripts/check-pilot.mjs). Keep the server key restricted to functions. Do not copy GitHub's synthetic build values to Netlify. Keep live payment credentials and outbound workers out of this pilot.
2. Confirm the final notices, approved terms version and the records Alea wants retained. The code currently has no approved terms hash. Bind only the final approved document and check that its bytes, version, URL and database entry agree. Do not simulate acceptance. The public sign-in route renders the notice pages directly, so verify both links after any copy change.
3. Verify a private backup destination that Alea controls and a separate password manager or recovery key she can access without Matthew. Use matching encrypted database and Storage snapshots. Privately record checksums, time, Auth configuration, policies, ownership, key custodian and any omissions. Have Alea or her authorised second operator retrieve, decrypt and verify both copies independently. Keep the key separate from the archives. The GitHub restore and Matthew's local files do not meet this test. No seller uploads until ongoing private backup coverage has been tested. The [recovery workflow and storage changes](https://github.com/officialholyhub-star/holyhub-mvp/tree/codex/holyhub-isolated-restore) are on a separate review branch.
4. Apply the safeguards in [the existing main-site review](main-site-pilot.md). Compare migration history and actual definitions, verify empty private picture buckets and reconcile earlier approvals. Do not clear buckets, repeat migrations, open registration, change legacy public files or enable sales. A historical rejection alone never proves prior approval.

## Database and build approval

Have the reviewer compare the nine [baseline scripts](../tests/privacy/pending.txt) with the hosted target. The isolated tests use that baseline. Resolve missing dependencies before proceeding and avoid unrelated payments work. With approval, verified checkpoints and writers isolated, use the following order for a fresh installation after the prerequisites.

1. [Private returns, publication and file rules](private-lister-staging.sql)
2. [Setup progress, working drafts, approval-only usage and trading holds](pilot-continuity.sql)
3. [Invitation expiry, revocation, API restrictions and the closed gate](pilot-invitations.sql)
4. [Shop revisions and protected shop saving](shop-draft-review.sql)
5. [Private first registration, recovery and session limits](pilot-registration.sql)

The [approval-only upgrade](approval-only-usage.sql) is for installations already using the earlier submission rule. Skip it on a new installation with this branch. Never re-seed or delete existing usage automatically. Preserve historical approvals, including archived and deleted items. Record each approved change in migration history. Test writer role ownership and restrictive policies on the actual host. Stop if a permission or ownership check fails.

Keep both pilot flags on. Never run the public admission release script to invite two people. Verify the pre-request hook is active and the closed gate rejects data requests before enabling test membership. Use a controlled deployment of the approved revision. Compare the deployed commit and URL with the approved ones.

## First sign-in and acceptance tests

Use [the operator procedure](private-registration.md) with two different, controlled inboxes. A new member confirms their age, chooses a password, signs in and applies through the existing customer account. Arrange an invited MFA administrator to review the application and private legal details. Never enter declarations for people, send passwords by email or turn on general signup.

Use two synthetic identities in a controlled hosted environment first. Record only case labels, revision, date, outcome and follow-up, without private file URLs or personal details.

| Test | Expected result |
| --- | --- |
| Signed out | The homepage opens Coming soon, both notices and sign-in work. Catalogue and private pages reveal no records. Signup and checkout remain unavailable. |
| New users | Open an email link twice before use. Neither GET consumes it. Enter the invited address and choose a password. Verify wrong address, missing declaration, replay, expiry and withdrawal all fail. Confirm no lister permission before review. |
| Recovery | Verify identity, issue to original inbox and change password once. Confirm the old password, existing sessions, refreshed sessions and reused link fail. Verify saved work and membership end stay unchanged. |
| Business A | Save an unfinished shop, add a product and photo. Wait for saved confirmation. Resume on another device with no copied browser data. Check text, stock, price, gallery, step and revision. |
| Business B | Repeat with different details. Verify neither user can see, change or download the other's shop draft, application, address, product or private file, including a copied URL. Verify direct Storage access separately. |
| Two edits | Save on B's second device, then submit an older revision from the first. The later saved record survives. |
| Expired or revoked | An existing session loses access on the next request, including the photo. Check existing signed link expiry separately. |
| Allowance and trading | Drafts, pending items and rejections cost no slots. Repeated approval of a single item counts once in isolation. No public publication, payments, checkout, worker claims or payouts. |
| Closure | Use a synthetic record and the [retention procedure](pilot-retention.md). Verify denial after closure and exclude that identity from any restored access. |

If any step fails, keep real invitations on hold. Close admission, isolate writers and preserve all progress. [Shop rollback](shop-draft-rollback.sql) requires a closed gate and archives draft data in a restricted table. It does not reverse other migrations. Never restore an old database over active work.
