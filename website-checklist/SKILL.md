---
name: website-checklist
description: Run a website through its pre-launch or test checklist, one skill at a time, tracking what passed, what was fixed and what is left in a checklist file in the repo. Covers clean-up of ported WordPress markup, content and copy, design and accessibility, SEO and structured data, AI search, conversion, analytics and conversion tracking, launch day, and the weeks after. Use this whenever someone is about to launch, relaunch or migrate a website, asks "is the site ready", wants a QA, test or audit pass over a whole site, asks what to check before go-live, or wants to resume a launch checklist, even if they don't say "checklist".
---

# Website checklist

A launch goes wrong in the gaps between specialities: the SEO was checked but the form posts
nowhere, the design was polished but the site still says `noindex`. This skill walks a site
through every area in a sensible order, hands each area to the skill that knows it best, and
keeps one running record so nothing is skipped silently and a long run can resume later.

## The checklist

Edit this table to add, remove or reorder items: the order below is the order of the run. The
**Mode** column says which runs include the item: `launch` (full pre-launch), `test` (quick QA
pass on a site that is already live or in staging), or both.

| # | Phase | Item | Skill | Mode | Skip when |
|---|---|---|---|---|---|
| 1 | Build | Repo builds and its own checks pass (build, tests, verify gates) | none, run the repo's commands | launch, test | no build step |
| 2 | Build | Legacy WordPress/page-builder markup and CSS cleaned up | `wp-markup-cleanup` | launch | site wasn't ported from WordPress, or already clean |
| 3 | Build | Code tidy-up of recent changes | `simplify` | launch | nothing changed in code |
| 4 | Content | Copy proofread: typos, wrong numbers, placeholder text ("Suggested text:", lorem ipsum) | `copy-editing` | launch, test | |
| 5 | Design | Visual and UX audit, polish pass | `impeccable` | launch | design signed off by a designer |
| 6 | Design | Accessibility and interface guidelines review | `web-design-guidelines` | launch, test | |
| 7 | SEO | Technical SEO: titles, descriptions, canonicals, headings, redirects, sitemap, robots | `seo-audit` | launch, test | |
| 8 | SEO | Structured data (JSON-LD) valid and fitting each page type | `schema` | launch | |
| 9 | SEO | Navigation, URL structure and internal links | `site-architecture` | launch | small site with unchanged structure |
| 10 | SEO | Visibility in AI answers (ChatGPT, Perplexity, AI Overviews) | `ai-seo` | launch | |
| 11 | Conversion | Key pages and contact or lead forms convert | `cro` | launch | |
| 12 | Tracking | Analytics installed and firing on every page | `analytics` | launch, test | |
| 13 | Tracking | Conversions (calls, form sends) tracked to ads and analytics | `conversion-tracking` | launch | no ads and no conversion goals |
| 14 | Launch day | Indexing switch on (no `noindex`, robots.txt allows crawling), only on the production build | none, manual | launch | |
| 15 | Launch day | Redirects from old URLs answer with one hop to the right page | none, manual (curl each) | launch | brand-new site |
| 16 | Launch day | One real test submission through every form, received at the right address | none, manual | launch, test | no forms |
| 17 | Launch day | 404 page, HTTPS, www/non-www and trailing-slash behaviour | none, manual (curl) | launch, test | |
| 18 | Launch day | Sitemap submitted in Google Search Console and Bing Webmaster Tools | none, manual | launch | |
| 19 | After launch | Re-run technical SEO 2 to 4 weeks after launch (coverage, 404s in Search Console) | `seo-audit` | launch | |

A row whose skill isn't installed stays on the list as a manual item: do the check by hand and
note that the skill was missing.

## Running it

1. **Find the site and the record.** Work out the repo, the build output, the live or staging
   URL, and the mode (`launch` unless the user says test, QA or audit of a live site). Look for
   `docs/website-checklist.md` (or the path the user names). If it exists, resume from it; if
   not, create it from the template below with every item for this mode set to `todo`.
2. **Read the repo's own rules first.** A CLAUDE.md, AGENTS.md or launch doc may already define
   gates, an indexing switch, or who approves what. Its rules win over this checklist: for
   example, never flip an indexing switch in a preview build because a row says so.
3. **Go through the rows in order.** For each one: say which item you're on, run the skill
   named in the row (or do the manual check), fix what is in scope, and update the record
   before moving on. Fix the plain mistakes the item turns up (a broken link, a missing alt
   text). Anything that changes wording, design or tracking, ask the user first. If the repo has a proposals or
   approvals process, use it.
4. **Keep the record honest.** `pass` means checked and nothing to fix; `fixed` means problems
   found and fixed (say what); `open` means found and not fixed (say why and who decides);
   `skipped` needs the reason from the Skip column or the user; `blocked` names what is missing
   (access, credentials, a decision).
5. **Stop at natural breaks.** After each phase, give a short summary and ask whether to go
   on. Launch-day rows change the live site; do them only when the user says it is launch day.
6. **Finish with the summary** from the record: counts per status, the open items with owners,
   and the after-launch dates.

## Record template (`docs/website-checklist.md`)

```markdown
# Website checklist: <site> (<mode>)

Started <date> · Site <url> · Repo <path>

| # | Item | Skill | Status | Notes |
|---|---|---|---|---|
| 1 | Repo builds and its own checks pass | repo commands | todo | |
| … | | | | |

## Open items
- #<n> <item>: <what is wrong>, <who decides / what is needed>

## After launch
- <date + 2–4 weeks>: re-run #19
```

## Adding a skill to the checklist

Add a row to the table above with its phase, a one-line item written as the outcome you want
("Images compressed and sized"), the skill name exactly as it appears in the skills list, the
mode, and when to skip it. Put it where it belongs in the order: clean-up before content, content
before design, design before SEO, everything before launch day.
