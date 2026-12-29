> Historical staging evidence only. The [main-site pilot runbook](main-site-pilot.md) supersedes this target, sequence and deployment plan. Do not reuse staging approvals, ledger counts or credentials.

# Invitation-only Netlify staging

Draft only. Keep the original Netlify project untouched. Builds stay stopped,
alea/stage4-payments remains its public production branch, PR deploys stay
disabled and previews stay team-only. No invitation needs a Netlify seat.
Do not merge this staging-only lock into production.

## Before any hosted change

1. Confirm exclusive use of holyhub-stage4-test (ueqwzpuiuidihzhtbmvo).
   Check deployed sites, old deploy URLs, branches, CI, local clients and key
   holders. If the existing public site depends on this backend, stop. The
   proposed policies and Auth settings apply project-wide.
2. For each writer record owner, baseline, pause method, evidence of denial,
   in-flight drain, retry strategy and exact restoration method in a restricted
   log. Include Auth login/refresh/recovery and admin provisioning, REST,
   GraphQL, Realtime, Storage, signed upload issuers, S3, workers, cron,
   webhooks, mail queues, payment retries, SQL pools and direct connections.
   Disable only under separate approval. [Read-only counters](pilot-writers.sql)
   supplement operator inspection. Quiet logs or stopping builds cannot prove
   isolation. Unknown credentials, outstanding upload capabilities, an active
   session able to write, or an unverified service path block the change.
3. Follow [the existing recovery and privacy plan](privacy-staging.md) and
   [the phase gates](private-lister-validation.md). Keep the target isolated
   throughout. Never replay C13 or activate terms. Require a new recovery point
   at each phase boundary. Inventory role settings separately, including
   authenticator and all external Auth hooks. Database archives omit role
   configuration, hosted settings, secret custody and Storage object bytes.
4. The [capture helper](../ops/staging/backup.sh) requires explicit
   --capture-stage on an approved workstation, a matching pg_dump version,
   verified direct TLS connectivity and full export permissions. Supply
   absolute STAGE_CA, STAGE_PASSFILE (0600), private off-repo STAGE_BACKUP_DIR
   and an independently verified uppercase STAGE_RECIPIENT fingerprint.
   No passphrase or private key belongs on the capture host. Stop on warnings.
   Authenticate the checksum separately and hold a second encrypted copy
   independently. A second operator must demonstrate a complete isolated
   restore with equivalent roles and extensions, blocked egress, verified Auth,
   history, policies, functions, grants and data. Verify separate byte recovery
   for all 22 public product files and one public logo without moving,
   overwriting, deleting or changing their visibility. Preserve refund evidence.
   Reconcile closures and suppressions before reopening any recovered system.

## Phase C after separately verified A and B

[Proposal](pilot-invitations.sql) SHA-256
`7f871ab96898fb78a1e3dfd6983329fc85270520d30f3b6b55af8b1cb5cb2176`.
Require explicit approval, a reserved unused version and verified 51-entry
ledger before applying. Use an approved transactional runner. Verify the
closed gate, grants and policy coverage before commit. Roll back on failure.
Reconcile only this version (52 entries) on success. If interrupted, hold
access and reconcile actual catalog and ledger before any retry. Restore the
phase B checkpoint and external settings only with recovery approval.

Keep private unexposed. Review existing PostgREST hooks and exposed schemas.
Require only the reviewed public API, disable GraphQL and unused Realtime
paths, reload config and schema, and verify the pre-request hook actually
runs for all client roles including RPC and views. Verify both private buckets
and Storage RLS separately. Existing public URLs remain public. Previously
issued signed URLs can remain usable until expiry. Block opening until all
such capabilities are accounted for. Privileged keys bypass RLS.

Disable public and anonymous signup, OAuth, phone, OTP registration and all
mail workers. Install and verify the staging Send Email discard hook and
before-user-created denial hook where supported. Require effective provider
signup denial and zero outbound mail including password recovery and account
notifications. Do not configure Stripe, mail transports or background tasks.
Leave the project closed if any required control cannot be verified.

## Separate staging project after release approval

Use a new Netlify Free project with staging/private-listers-9441 as its own
primary branch. No previews, branch builds or automatic publishing. Check
shared team credit consumption before a single approved publish. Configure
site-specific PILOT_SITE_ID matching SITE_ID, NEXT_PUBLIC_SITE_URL equal to
the site's canonical HTTPS netlify.app URL, NEXT_PUBLIC_SUPABASE_URL pointing
to the staging ref above and its NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
PILOT_SERVICE_ROLE_KEY is a staging service-role JWT for server functions
only. No inherited production credentials. Verify environment scope before
linking Git. Build checks cannot inspect runtime-only secrets.

Only /pilot-login and framework static assets need guest access. Test the
canonical host, every deploy URL, direct functions, RSC, server actions,
image optimizer, private downloads and CDN caching before invitations.
The standalone login uses Supabase password authentication. Use pre-existing
verified staging identities with their own recorded adult declarations.
For new users require a separately reviewed manual provisioning process
with genuine consent and no automatic emails. Never manufacture declarations.
An authorised database operator records the verified Auth UUID and finite
expiry in private.pilot_invitations. No user or service API can invite itself.
Set revoked_at to withdraw access. The private.pilot_gate singleton starts
disabled. Only open first for synthetic invitees under separate approval.
Closing it blocks new user data requests without rebuilding. It cannot stop
in-flight work, privileged writers, Auth sessions or previously copied files.

Test two invited users, an uninvited account, expired and revoked invitations,
signed-out access and MFA moderation. Retain the cross-owner and closure checks
in the phase B plan. Confirm original images and all provider queues unchanged.
No external invitations until explicit review.

Local evidence only. The isolated postgres:17 fixture accepts
`bash tests/privacy/pilot.sh invitations` and
`bash tests/privacy/pilot.sh recovery`. Recovery uses temporary synthetic
keys and an empty database sharing fixture roles. It does not demonstrate
independent custody, managed-service compatibility or hosted disaster recovery.
