---
name: lead-tracking
description: Track phone number clicks, Contact button clicks and real form sends on a deployed website, with the page and the spot on the page (header, mobile menu, hero, footer) each click came from, sent through Google Tag Manager to GA4. Adds one site-wide script (phone_click, contact_click, generate_lead that fires only after a successful send, never on refresh), tests it in a browser, then gives step-by-step Tag Manager and GA4 instructions (variables, trigger, tag, key events, custom dimensions) and checks for old events that would double-count leads. Use this whenever someone wants to track phone clicks, call clicks, tel links, Contact Us or quote buttons, form submissions or leads in Google Analytics or Tag Manager, asks "which page do calls come from", wants GA4 key events or conversions for a small business site, or has just deployed a site and wants tracking set up, even if they only say "can we track the phone number".
---

# Lead tracking: phone clicks, contact clicks, form leads

A small business site has three moments that matter: someone taps the phone number, someone
heads for the contact form, and someone actually sends it. This skill makes the site report all
three to Tag Manager with where they happened, then walks the owner through the Tag Manager and
GA4 screens so the numbers show up in reports, without counting anything twice.

It is built for sites that already load Google Tag Manager. If the site has no GTM container,
set that up first (the `analytics` skill covers it) or ask the owner for the container ID.

## Files

| File | What it is |
|---|---|
| `assets/tracking.ts` | The site script. One click listener for `tel:` links, contact links and `data-track` links, plus the lead guard. Config block at the top. Works as plain JS if the types are stripped. |
| `scripts/check-tracking.mjs` | Browser check: clicks every phone and contact link on the pages you name and lists the event and location each one sent; then tests the lead guard (once on the thank-you page, never on refresh, direct visit or after a failed send). |
| `references/gtm-ga4-setup.md` | Step-by-step Tag Manager and GA4 instructions for the owner, the duplicate check, reports, and the mistakes people make on those screens. Hand it over in step 6. |

## Events

| Event | When | Parameters |
|---|---|---|
| `phone_click` | any `tel:` link | `link_location`, `link_text`, `link_url` |
| `contact_click` | a link to a contact page, or a same-page jump to a form | same |
| `generate_lead` | a form was sent successfully | `form_name`, `form_route`, `form_page` |
| `<data-track value>` | links marked `data-track="name"` | same as clicks |

GA4 adds the page (`page_location`) to every event on its own, so "which page" needs nothing
extra. `link_location` says where on the page: `data-track-location` on the link or a wrapper
wins, then the `REGIONS` selectors (mobile menu, header, footer), then the section (`hero`, the
section id, or its `aria-labelledby` id without `-title`).

The lead event is `generate_lead`, Google's recommended name, not `form_submit`: GA4's enhanced
measurement already sends `form_submit` on every submit attempt, failed ones included, and the
two would mix.

## Workflow

### 1. Recon (look before asking)
- **GTM:** find the container snippet (`GTM-…`) in the base layout, and whether it's left out
  in dev. Look for a direct `gtag` / GA4 snippet too: two senders double-count.
- **Existing tracking code:** `dataLayer.push`, `gtag(`, `data-track` attributes, old click
  listeners. The new script replaces them; keep their event names working.
- **Phone links:** where the number comes from (one data file is best) and that every visible
  number is a `tel:` link. A number in plain text can't be tracked.
- **Contact links:** the contact page paths and any buttons that jump to an on-page form
  (`#request`), which `isContactLink` catches through `LEAD_FORMS`.
- **Forms, the important part.** Read the submit path to find where success is known:
  - *Redirect forms* (POST to a handler that redirects to a thank-you page, or `_next`): success
    is the thank-you page. Find the failed page too.
  - *AJAX forms* (`fetch`, then a success message): success is the branch after a good response.
  - *Third-party embeds* (HubSpot, Jotform, Calendly iframes): each signals success its own way;
    use the `conversion-tracking` skill's snippets for those.
- **Ask the one thing the code can't show:** does anything already send conversions from GA4
  itself, Tag Manager, or a server (old "thank-you page" events, Google Ads or Meta tags)?
  Step 5 checks, but the owner often knows.

### 2. Add the script
- Copy `assets/tracking.ts` to `src/scripts/tracking.ts` (or the site's scripts folder) and fill
  in the config: `CONTACT_PATHS`, `LEAD_FORMS`, `THANKS_PATH`, `FAILED_PATHS`, `REGIONS`
  (check the site's header, mobile menu and footer markup).
- Load it once, from the base layout, so every page has it. In Astro:
  `<script>import '../scripts/tracking';</script>` before `</body>`. Remove the old listener it
  replaces.
- Wire the form success:
  - Redirect forms: call `markFormSent(form)` in the shared submit handler, **after**
    validation and any spam-check wait has passed, right where the button goes busy. If the
    forms have no shared handler, add a small submit listener that skips
    `e.defaultPrevented`.
  - AJAX forms: call `leadSent(form)` in the success branch only.
- Mark one-off links by hand where useful: `data-track="financing_click"`,
  `data-track-location="pricing table"`.
- Don't change visible wording or design; this is tracking only.

### 3. Build and test in a browser
- Build with the repo's command; type check if it has one.
- Serve the build (Astro: `astro preview`), install Playwright in a scratch folder
  (`npm i playwright`; it uses the installed Chrome), and run:

  ```sh
  node check-tracking.mjs http://localhost:4321 --page / --page /contact/ --page <a location or service page> \
    --thanks /contact/thanks/ --failed /contact/not-sent/ --mobile-menu ".mobile-menu summary" --mobile-panel ".mobile-menu"
  ```

  Every phone and contact link should show one event with a sensible location; fix the
  `REGIONS` selectors or add `data-track-location` where it says `body` or a cryptic id.
- Test one real validated submit too: fill a form on the preview (remove the spam-check widget
  in the test if it blocks), submit, and check `sessionStorage` holds the pending lead; an
  invalid submit must leave it empty. The handler isn't running in preview, so the lead guard
  check covers the thank-you side.
- Stop the preview server you started.

### 4. Commit
Commit to the branch the repo uses, with what was added and that GTM setup is pending. Push
or deploy only when the owner asks: nothing reaches GA4 until the site is live **and** the
container is published.

### 5. Duplicate check (sites that had tracking before)
Ask for screenshots if you have no access: the GTM Tags list, GA4 Admin → Events (key events),
and Events → Custom configurations. Look for:
- an event built from page views of the thank-you page (often a custom name like
  `Sales_Inquiry`, or even `generate_lead` itself), which double-counts leads;
- starred key events nothing sends;
- older GTM tags on form submits or button clicks, and the same pixel loaded by two tags.

Report what you find and the exact change, then let the owner decide: ad accounts may bid on
the old events. Section 4 of the setup reference has the fixes.

### 6. Hand over the GTM and GA4 steps
Give the owner `references/gtm-ga4-setup.md` adapted to the site: their container and
measurement IDs, any extra `data-track` event names in the trigger regex, and the parameter
list. Owners usually do this with screenshots in hand, so expect follow-up questions on these
screens; the "Common mistakes" table covers the ones seen so far (variables in the wrong
column, Tag Manager Admin vs GA4 Admin, "Create without code", not publishing).

### 7. Verify after publish
Once deployed and published: Tag Manager Preview + GA4 DebugView for clicks, one real form
send marked "TEST tracking" (it emails the real recipient, so say so and get a yes first), and
Realtime for `generate_lead`. Report each part as checked, reported by the owner, or still
pending. A tag firing in Preview is not the same as GA4 receiving it.

## Report
- What was added (files, where it loads, how the form success is wired) and the commit.
- Browser check output: each link → event → location, and the lead guard results.
- The setup steps handed over, with the site's IDs filled in.
- Duplicates found and the change recommended for each.
- Limits, said plainly: `phone_click` is a tap, not an answered call (that needs call
  tracking); visitors who block tracking or decline consent aren't counted.
