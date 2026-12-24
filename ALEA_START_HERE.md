# Alea: start here

Hi Alea,

The HolyHub marketplace is here: **[Open HolyHub](https://holyhub-marketplace.matthewjeanty6.chatgpt.site/)**.

The launch is for discovering Christian businesses, products and events. Customers contact each business or organiser through its own website. HolyHub does not take payments or sell tickets in this version.

## Your handoff and launch instructions

Use **[your launch pack](ALEA_LAUNCH_PACK.md)** for the plain-language walkthrough, or keep **[the six-page PDF](docs/Alea-HolyHub-Launch-Pack.pdf)**. It covers:

- Getting your own administrator access.
- Reviewing businesses and leaving helpful messages.
- Helping business owners add photos and publish products.
- Creating, checking and publishing events.
- The daily routine, where messages go and how backups work.
- The checks before launch and what to do if something goes wrong.

## Where things stand

There is already a public version of the marketplace. The December improvements are prepared on `codex/launch-readiness-20261224` for review into `codex/full-marketplace-mvp`. They have **not been published**. The new Operations page, backup download, personal information download and cookie notice arrive with that update.

Local software checks have passed. Wider launch still needs your named access, a real hosted listing walkthrough, privacy and participation approval, agreed application/inbox coverage, a verified hosted backup and working alerts. Page 5 of the pack explains these without the technical detail.

## The first thing to send Matthew

Sign in with your own ChatGPT account and open **My account**. Tell Matthew the exact email shown there so he can configure your administrator access. You do not need to send a password or sign-in code. A public contact email or GitHub account does not automatically identify your ChatGPT account.

Once configured, you should see **Open administration** in My account. Check it yourself before taking over reviews. Your website editing access is a separate permission that Matthew must confirm too.

## Where applications and messages go

Applications made in the marketplace appear under **Applications** in administration. Review decisions appear in the owner's account and **Updates**. They are **not emailed** in this version.

The public contact address is **Official.holyhub@gmail.com**. Agree who checks it and who covers when that person is away. The older landing-page Tally form is separate. Its notification recipient has not been verified, so please do not assume those submissions arrive in this inbox or inside the marketplace.

## For Matthew or your developer

The live marketplace uses the **`sites/`** application, with ChatGPT sign-in and Cloudflare database/photo storage. The repository root contains the retained Supabase application, which is a separate system. The `holyhub.co.uk` landing site is separate too. Do not deploy the root app or change the landing/email DNS as part of this release.

- [What changed and what remains open](sites/LAUNCH_REVIEW.md)
- [Observed tests and their limits](sites/REVIEW_EVIDENCE.json)
- [Operations, backups and recovery](sites/OPERATIONS.md)
- [Privacy and implementation review points](sites/LEGAL_REVIEW.md)
- [Technical setup and hosting handoff](sites/SITES_HANDOFF.md)
- [Responsive UX review and screenshots](sites/UX_REVIEW.md)

Updated 24 December 2026. This handoff does not itself approve a wider public launch.
