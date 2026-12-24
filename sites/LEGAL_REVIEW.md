# Operator decisions required before wider launch

Prepared 24 December 2026. These are evidence gaps and proposed review tasks, not a legal approval or signed operating policy.

## Confirmed technical scope

This release has public business, product and event discovery; ChatGPT sign-in; profiles and applications; human review; private photo storage; in-account updates; and no HolyHub payments or ticketing. The separate landing page uses a different waitlist/Tally flow. The root Supabase app is retained separately and does not serve the public Sites URL.

The original supplied notice at `holyhub.co.uk/privacy` has not been rewritten. The marketplace privacy page describes this version's data flow, identifies the supplied sole-trader operator and links the supplied notice. A legal reviewer must resolve differences between the two notices before describing them as one approved policy. In particular, the landing notice's Supabase/Stripe/HubSpot list does not describe the Sites marketplace's account/database flow.

## Decisions and evidence

| Point | Facts to review | Required owner/legal outcome |
| --- | --- | --- |
| Controller | Alea supplied her name as sole trader trading as HolyHub, contact email and correspondence address in the earlier notice. | Reconfirm the current controller and appropriate public contact/address details. |
| Provider and transfer record | This version receives a Site account ID, email and optional name through ChatGPT; stores records in Sites D1 and sanitised photos in private R2; uses OpenAI/Cloudflare hosting. | Verify the contracts, roles, subprocessors, locations, international-transfer arrangements and wording. Code cannot prove those terms. |
| Purpose and legal basis | Profile/listing processing, moderation, in-account notifications, security limits and support are implemented. There is no marketing subscription here. | Map each purpose to the applicable basis and provide clear collection-time information. |
| Religious information | A business application confirms Christian business status and can include text and uploads. | Assess whether submissions or inferences reveal an individual's beliefs and identify any additional condition and safeguards if required. Do not assume the website's subject makes every visitor a religious-data record. |
| Age and participation | The earlier supplied notice describes adults-only interactive participation. This marketplace currently has no age verification/declaration. | Confirm how this applies to account creation/listing, whether additional measures are required, and appropriate public wording. Do not collect dates of birth by default. |
| Retention and deletion | Data persists; self-export and operator contact are implemented. There is no automatic account deletion or approved retention job. Rate-limit rows also persist. | Approve criteria/periods for account, application, listing/photo, moderation, security, request and backup records; assign responsibility for deletion and audit it. |
| Cookie inventory | The application adds no optional analytics/pixels/device storage. Identity/security is handled by Sites/ChatGPT and Cloudflare. | Inspect the actual hosted browser/network/storage behavior and approve the cookie notice and any necessary consent controls before adding optional tracking. |
| Participation and external transactions | Businesses publish content and external links; customers buy/book outside HolyHub. | Approve participation/content rights, moderation/appeal, external-sale responsibility, prohibited listings and complaint wording. No checkout, fee or ticket terms should be presented as active. |
| Contacts and reports | The public Contact page directs privacy/content questions to the supplied Gmail address. | Confirm actual inbox access, moderation coverage and a private request/report log. A mailto link is not proof of delivery or monitoring. |
| Separate historical records | The landing page's D1 waitlist, Tally applications, Gmail and any CRM exports may still exist. | Verify those systems and their separate notifications/retention. No existing Tally account or notification recipient has been inferred. |

## Primary guidance to use during sign-off

- ICO, privacy information: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-be-informed/
- ICO, special-category information: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/special-category-data/what-is-special-category-data/
- ICO, cookies and similar technologies: https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guide-to-pecr/cookies-and-similar-technologies/
- OpenAI privacy policy: https://openai.com/policies/privacy-policy/
- Cloudflare cookies: https://developers.cloudflare.com/fundamentals/reference/policies-compliances/cloudflare-cookies/

Record the named reviewer, decision date and supporting evidence privately or in an appropriate non-sensitive review record. Then update only the relevant launch attestation. Publishing this document or passing CI does not constitute approval of its unresolved items.
