# HolyHub launch review, 24 December 2026

## Active release

Matthew confirmed the launch scope as discovery, business listings and events, with no HolyHub payments. `sites/` is the authoritative runtime for https://holyhub-marketplace.matthewjeanty6.chatgpt.site. The root app is the retained Next.js/Supabase variant.

Baseline inspected: GitHub `codex/full-marketplace-mvp` at `737a85f`; hosted Site version 13, source `b10bf6856af55a3ae096954db185eb86bd7ef60a`. The GitHub Sites mirror matched the hosted source apart from line endings/final newlines in the migration metadata. Existing applied migrations were not rewritten.

## Engineering changes

- Patched React/RSC, Next and Vite dependencies; locked compatible advisory fixes. Root app dependencies are patched separately.
- Business submission, approval and product publication require a contact website/social profile. No payment flow was added.
- Review decision, applicant update and audit entry are transactional. Business saves, moderation, account suspension and event changes also commit with their required activity records. Stale changes return a conflict response; provider failures return a safe recovery message rather than exposing database details.
- Explicit review selection replaces default approval. Oversized/unsupported forms get appropriate responses. Public/private ownership tests include a second local member.
- Added administrator operations and a complete database/photo backup stream with a final manifest, checksums and a separate local verification/restore drill.
- Added owner-scoped account export and contact/report/privacy-request guidance.
- Added a marketplace cookie/storage page and footer navigation. The earlier supplied landing notice remains intact.
- Readiness checks avoid scanning every saved record on each poll and fail without valid administrator configuration.
- Form submissions lock synchronously against repeated clicks, focus recoverable errors, retain entered data on failure and warn before leaving unsaved edits. Photo removal asks for confirmation. Navigation/search acknowledges loading immediately without changing the established Sites authentication/document routing.
- Touch controls use immediate press feedback, footer/pagination links have larger targets, mobile fields use 16px text, narrow grid children can shrink and hover movement is disabled on touch devices. Existing colours, type, logo and page structure are preserved.
- CI now covers the actual review branch, runs Sites integration/restore tests and rejects high/critical dependency advisories. Release attestations have a separate fail-closed check.

## Wider launch remains gated

Run `npm run check:launch` in `sites/`. It must continue to fail until the named reviewer/evidence fields in `launch-readiness.json` establish each external requirement. Local integration tests do not complete live-provider or legal checks.

1. Alea's actual ChatGPT email and witnessed administrator access. Matthew did not know that email during this review; no guessed account was promoted.
2. A real hosted sign-in → application → approval → uploaded photo → public listing journey and persistence/ownership checks. The public sign-in link reached OpenAI authentication during review, but no signed-in operator session was available.
3. Approved controller/provider, cookie, age/participation and retention/deletion wording/process. See `LEGAL_REVIEW.md`.
4. Named moderation/contact-inbox coverage, including absence of email alerts.
5. A verified backup and isolated restore using authorised hosted records/photos, plus agreed ongoing backup coverage. A local fixture drill is separate evidence.
6. An active health monitor and confirmed failure recipient. The supplied scheduled workflow must be present on the default branch for GitHub to run it.

## Verification record

The responsive interaction changes and observed browser scope are recorded in [UX_REVIEW.md](UX_REVIEW.md), including local screenshots. No production speed percentage or live Core Web Vitals claim is made.

See `REVIEW_EVIDENCE.json` for observed checks and their limits. The working branch is intended for review into `codex/full-marketplace-mvp`. Neither this file nor a local build announces a public launch. Do not deploy the root Supabase app by mistake or alter the landing/email DNS.
