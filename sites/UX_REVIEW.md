# Responsiveness and interaction review

Reviewed 24 December 2026 against the existing HolyHub design. The scope remains discovery, business listings and events. No new navigation model, payment flow or visual redesign was introduced.

| Before | After | Why |
| --- | --- | --- |
| A repeated click could arrive before React updated pending state. | A synchronous submission lock accompanies the disabled fieldset and saving status. | A fast second click cannot start another client submission. |
| A failed save showed an error without moving focus. | The error receives focus; field values remain in place; network failures tell the user to check whether the change saved. | People can find the error and avoid blindly repeating an uncertain mutation. |
| Leaving an edited form had no warning; removing a photo was immediate. | Edited save forms warn on departure, and photo removal asks for confirmation. | Avoid accidental loss of work while keeping ordinary browsing immediate. |
| Document navigation and search had no immediate loading acknowledgement. | A small accessible loading status appears when internal navigation/search starts and resets on page show or departure. | Give prompt feedback while retaining the established Sites authentication/document routing. |
| Product rows were fetched before starting the separate result-count query. | Both independent reads start together. | Remove an avoidable serial database wait without caching private or stale content. |
| Mobile numeric fields used a general keyboard, and some targets were small. | Price/quantity use decimal/numeric keyboards; mobile text fields use 16px text; footer/pagination links have 44px targets. | Make forms and navigation easier to use on a phone. |
| Hover movement also applied on touch devices. | Touch devices avoid hover movement; press feedback is brief and reduced-motion preferences remain respected. | Keep repeated interactions immediate and avoid sticky touch hover effects. |

## Browser observations

- 390px phone: homepage and discovery layout, search query persisted in the URL, appropriate no-match result, 16px search text and no horizontal overflow.
- Local signed-in profile: a whitespace-only name produced a server error, retained its value and focused the alert. A corrected profile save returned the saved confirmation.
- 320px phone: account, business application and administrator operations remained within the viewport; form fields retained readable sizes. Administrator and footer navigation wrap.
- 768px tablet: events layout, search and empty state fit without horizontal overflow.
- 1280px desktop: original homepage, branding, header and administrator operations layout remained intact. The final inspected tab reported no console errors.

These are local Chromium observations using fixed, isolated test accounts. They do not establish real hosted identity, Safari/device coverage or live Core Web Vitals. No speed percentage or production latency improvement has been claimed.

![Local desktop homepage](docs/qa/desktop-home.jpg)

![Local phone homepage](docs/qa/mobile-home.jpg)

## Reviewed code locations

- `components/action-form.tsx:20`: submission lock, departure warning, focused error and pending feedback.
- `components/navigation-feedback.tsx:5`: document-navigation feedback and lifecycle reset.
- `components/forms.tsx:5`: mobile input modes and URL autofill.
- `app/products/page.tsx:12`: independent catalogue reads in parallel.
- `app/globals.css:459`: responsive interaction feedback and touch target rules.

Review reference: [Web Interface Guidelines](https://github.com/vercel-labs/web-interface-guidelines/blob/main/command.md).
