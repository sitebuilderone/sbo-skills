# Tag Manager and GA4 setup for lead-tracking events

Hand these steps to whoever manages the site's Tag Manager container and GA4 property. Give
them the container ID (GTM-…) and the GA4 measurement ID (G-…) found in the recon. Steps are
written for someone clicking through the screens, so keep the screen names as they are.

Contents: 1. Tag Manager · 2. GA4 key events · 3. GA4 custom definitions · 4. Check for
duplicates · 5. Verify · 6. Reports · Common mistakes

## 1. Tag Manager (tagmanager.google.com, the site's container)

**Variables** → User-Defined Variables → New → Data Layer Variable. Make one each, named the
same as the data layer key:

`link_location`, `link_text`, `link_url`, `form_name`, `form_page`

(Add `form_route` too if the site's forms send a route field.)

**Triggers** → New → Custom Event:
- Event name: `^(phone_click|contact_click|generate_lead)$`
- Tick **Use regex matching**
- Fires on: All Custom Events
- Add any `data-track` event names the site uses (e.g. `financing_click`, `review_click`)
  inside the brackets with another `|`.

**Tags** → New → Google Analytics: GA4 Event:
- Measurement ID: the site's G-… ID (should say "Destination found")
- Event Name: `{{Event}}` (the built-in variable, so one tag sends all three events)
- Event Parameters, one row per variable:

  | Event Parameter (type as plain text) | Value (pick with the variable button) |
  |---|---|
  | `link_location` | `{{link_location}}` |
  | `link_text` | `{{link_text}}` |
  | `link_url` | `{{link_url}}` |
  | `form_name` | `{{form_name}}` |
  | `form_page` | `{{form_page}}` |

- Triggering: the Custom Event trigger above.

**Preview** (top right), open the live site, tap the phone number and a Contact button: the
tag should fire once per click. Then **Submit** → Publish. Until it is published the live site
sends nothing to GA4.

## 2. GA4 key events (analytics.google.com, the site's property)

Admin → Data display → **Events** → **Create event** → choose **Create with code**:
- `generate_lead`: mark as key event, count **Once per event** (the site already makes sure
  each send counts once).
- `phone_click`: mark as key event, count **Once per session** (three taps in one visit are one
  call).
- Leave `contact_click` unmarked: it is a step toward the form, and the lead is counted when
  the form is sent.

"Create with code" only registers the name; the code is already on the site. GA4 shows "No
stream data detected" until the first real event arrives.

## 3. GA4 custom definitions

Admin → Data display → **Custom definitions** → Create custom dimension, scope **Event**:

| Dimension name | Event parameter |
|---|---|
| Link location | `link_location` |
| Link text | `link_text` |
| Form name | `form_name` |
| Form page | `form_page` |

If a parameter isn't in the dropdown yet, type it. Dimensions only fill in from the day they
are created, so do this when publishing.

## 4. Check for duplicates (on a site that had tracking before)

- **GA4 → Admin → Events → Custom configurations.** Events made with "Create without code"
  live here, often a `page_view` where the URL contains `/thanks` saved under a name such as
  `Sales_Inquiry` or `contact_lead`. Such an event counts every refresh and direct visit, and
  next to `generate_lead` it counts each lead twice. Unstar it (past numbers stay in reports)
  and delete the configuration. If a configuration is itself named `generate_lead`, delete it,
  or it merges into the real event and doubles it.
- **GA4 key events list:** any starred event the site doesn't send and no configuration
  creates will stay empty. Unstar it to keep the list honest.
- **Tag Manager tags:** look for older tags firing on form submits, button clicks or the
  thank-you page (GA4 events, Google Ads conversions, Meta `Lead`). Pause the ones the new
  events replace, after checking with the owner whether an ad account bids on them.
- **Two tags loading the same pixel** (e.g. two Meta Pixel tags with one ID) count every page
  view twice. Pause the older one.

## 5. Verify

- GA4 → Admin → **DebugView** while in Tag Manager Preview: each click shows its event within
  seconds, with `link_location` in the parameters.
- After publishing: one real form send (mark it "TEST tracking" so the recipient ignores it),
  then GA4 → Reports → Realtime should show `generate_lead` within a minute or two.
- Standard reports lag 24–48 hours; don't judge from them the same day.

## 6. Reports

Explore → Free form:
- Phone clicks by page: filter Event name = `phone_click`; rows Page path and
  Link location; value Event count.
- Leads by form and page: filter Event name = `generate_lead`; rows Form name, Form page.
- Contact clicks by spot: filter `contact_click`; rows Link location, Page path.

## Common mistakes

| What happened | Fix |
|---|---|
| Variables typed into the Event Parameter column and the Value column left empty | Parameter = plain name, Value = `{{variable}}` |
| Looking for Key events or Custom definitions in Tag Manager's Admin | They're in GA4 (analytics.google.com), not Tag Manager |
| "Create without code" used for these events | That builds a new event from page views. Use **Create with code** |
| Tag saved but container not published ("Added in this workspace") | Submit → Publish |
| A form event named `form_submit` | GA4's enhanced measurement already sends `form_submit` on every attempt. Use `generate_lead` |
| `phone_click` treated as calls answered | It's a tap on the number. Desktop taps often open nothing. Answered calls need a call-tracking number |
