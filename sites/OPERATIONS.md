# Operating the HolyHub discovery release

This runbook covers `sites/`, the application serving the ChatGPT Site. The repository root's Supabase app is a separate deployment. Payments, commissions, payouts and tickets remain off.

## Named access

1. Alea signs in to the marketplace with her own ChatGPT account and opens My account. The email displayed there is the identity to verify. A GitHub username or contact email is not proof of that account.
2. The Site owner verifies that identity with Alea, then adds the exact email to `HOLYHUB_ADMIN_EMAILS` using Sites runtime settings. Preserve the existing owner entry. Do not place the allowlist or credentials in Git.
3. Deploy the reviewed version and have Alea open administration herself. Record that witnessed result in `launch-readiness.json`, with a named reviewer. Do not mark it complete merely because the secret was edited.
4. Give Alea the required Sites editor access separately. Site ownership, GitHub permissions, browser sign-in and the application administrator allowlist are distinct controls.

Alea's actual ChatGPT email was unknown during the 24 December review. No guessed identity was promoted.

## Applications, enquiries and content reports

The operator must name a primary moderator and cover person before a wider launch. Their routine is to check `/admin`, event accuracy and the `Official.holyhub@gmail.com` contact inbox each working day. Confirm actual inbox access and send a harmless owner-controlled receipt test. Do not claim the inbox is monitored until someone accepts this responsibility.

- Applications appear in administration. They do not generate notification emails.
- A review needs an explicit decision and a message to the business owner. The database decision, applicant update and audit entry are committed together.
- Review outcomes appear in the applicant's account and Updates page.
- A business needs a public HTTPS website or social profile so visitors can contact it. Check the destination and ownership before approval.
- Editing an approved business returns it and its products to review. Editing a product returns it to draft.
- For a credible harmful-content report, hide the product or suspend the business/account while reviewing it. Keep a brief record of the report, decision, reason and response in restricted operator storage. Do not put personal reports in public GitHub issues.
- Review event dates and organiser links regularly. The schedule is human-maintained text; this application does not automatically expire events or sell tickets.

The older landing page's Tally form and D1 waitlist are separate. These marketplace workflows do not redirect to Tally or subscribe anyone to a marketing list.

## Database and photo recovery

An application deployment is not a data backup. D1 records and R2 photos both need recovery coverage.

An active administrator can open **Administration → Operations → Download complete backup**. The archive contains a transactional snapshot of all eight application tables, every photo referenced by that snapshot and a final checksummed manifest. It excludes runtime secrets and passwords. If a photo disappears during the download or the download is interrupted, verification must fail. Retry in a quiet period; do not treat a partial file as a backup.

Keep archives in restricted, encrypted storage outside the Site and repository. Use an organisation-managed encrypted folder or backup system rather than inventing archive passwords in code. The operator must approve the backup schedule, retention and access. A proposed starting point is one complete archive daily and before schema/deployment changes, with retention agreed alongside the privacy policy. This proposal is not an activated backup schedule.

From `sites/`:

```sh
npm run backup:verify -- /private/path/holyhub-backup.zip
npm run backup:restore-local -- /private/path/holyhub-backup.zip
```

The second command always creates a **new local** D1/R2 persistence directory under ignored `work/r-*`. It does not accept a production target or `--remote`. It restores the versioned schema, records and photos, checks foreign-key integrity and table counts, and reads restored photos back to check their checksums. Keep these working files private; remove them using your normal secure device/data-management process after review.

The bundled verifier limits archive size to 128 MB and total expansion to 192 MB. The online exporter streams photos and has a 25,000-row-per-table snapshot limit. It fails rather than truncating data. Larger installations need provider-managed exports, snapshots and restore tooling. Photo metadata is stripped when uploaded; the backup copies the stored, sanitised PNG.

A complete hosted-data recovery drill remains required: download an authorised backup from the real Site, verify it, restore it into an isolated environment and compare records/photos. Do not upload actual backups into a public repository or CI artifact.

Production recovery requires the Site/platform owner to approve and execute a provider-supported D1/R2 restore in a maintenance window. Stop writes, preserve the current state, restore records and matching immutable object keys together, recheck access/visibility and then reopen. The local restore tool deliberately cannot perform this destructive operation. Confirm platform-managed recovery and retention with the hosting owner; do not assume they are included.

## Monitoring and incident response

`scripts/check-live.mjs` performs read-only checks of health and public discovery routes. `.github/workflows/sites-monitor.yml` defines a six-hour schedule and manual trigger. GitHub only runs scheduled workflows present on the default branch. A file on this review branch is not an active monitor. The workflow checks out `codex/full-marketplace-mvp`, so merge the reviewed source there before enabling it from the default branch.

Name the person who watches GitHub Actions failures and confirm their notification settings. For stronger availability coverage, the owner can use an existing uptime service with the same `/api/health` URL. No alert recipient or external subscription was silently added.

If readiness fails, inspect the deployment, database and object bindings, administrator configuration and migration state. Public health reveals only readiness and the release mode; it does not expose members or counts. A 200 response does not prove that sign-in, legal review, real moderation coverage or disaster recovery is complete.

If a dependency advisory is found, assess the deployed bundle and patch supported versions, run the application checks, then ship the reviewed update. The build tool remains the established Vinext stack. Cloudflare local tools and the compatible React/RSC framework are pinned in the lockfile. Windows workerd requires the x64 Node runtime here; short persistence paths under work/i-* and work/r-* avoid native SQLite path-length failures. These local constraints do not establish a hosted failure.

## Access, correction and deletion requests

An active member can download their profile, business, product records, photo references and in-account updates through My account. This is not an export of the person's ChatGPT account or conversations. A suspended member can still contact the operator using the public Contact page.

For a privacy request, log its received date privately, verify identity proportionately, identify the relevant Site member and any separate landing-page/Tally/email records, and confirm the response deadline under the applicable law. Do not request unnecessary identity documents. The operator/legal reviewer must approve retention, exceptions, records to erase and handling of backups.

The application intentionally does not expose a one-click administrator deletion endpoint. Do not mark a request resolved just because a business was hidden. Confirm actual deletion/anonymisation across D1, R2, exports, inboxes, Tally and CRM where relevant, retain only an approved minimum request record and respond to the requester. Record the approved process in `LEGAL_REVIEW.md` before wider launch.
