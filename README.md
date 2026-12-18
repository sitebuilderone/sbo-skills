# sbo-skills

SiteBuilderOne's skills for building and launching websites, packaged as a Claude
Code plugin marketplace.

- Marketplace: `sitebuilderone`
- Plugin: `sbo` (skills are called as `/sbo:<skill>`)

| Skill | What it does |
|---|---|
| [website-checklist](skills/website-checklist/SKILL.md) | Runs a site through its launch or test checklist, one skill per item, and records progress in `docs/website-checklist.md` in the site's repo. |
| [wp-markup-cleanup](skills/wp-markup-cleanup/SKILL.md) | Strips WordPress/page-builder classes, CSS and per-page header/footer files from a ported site, replacing them with a small class vocabulary, and proves the content did not change. Scripts in `scripts/`. |
| [image-alt-text](skills/image-alt-text/SKILL.md) | Finds images with missing, empty or poor alt text across a built site and fixes them at the source, describing what each image shows without making screen readers read it twice. Script in `scripts/`. |
| [inline-css-cleanup](skills/inline-css-cleanup/SKILL.md) | Moves CSS a generator inlines into every page (Astro `<Font />` @font-face rules, small component styles) into cached external files, drops unused font faces, and proves the pages look and read the same. Script in `scripts/`. |
| [search-snippets](skills/search-snippets/SKILL.md) | Reviews every page's title and meta description against Google's guidance (about 60 and 140–160 characters, unique, true to the page) and fixes them at the source, checks that everything meant to be indexed can be (robots meta, noindex, canonical, robots.txt, sitemap.xml), and adds a custom 404 page. Script in `scripts/`. |
| [sitemap-robots](skills/sitemap-robots/SKILL.md) | Checks the HTML sitemap page, every XML sitemap (index and children) and robots.txt against the built pages: sitemap page present and linked from the footer, sitemap listing exactly the indexable pages on the production origin, robots.txt allowing crawling and naming the sitemap. Fixes them at the source (Astro, Eleventy, plain HTML). Script in `scripts/`. |
| [lead-tracking](skills/lead-tracking/SKILL.md) | Tracks phone clicks, Contact button clicks and real form sends on a deployed site, with the page and spot on the page, through Tag Manager to GA4; tests it in a browser and hands over step-by-step Tag Manager and GA4 setup, including a check for old events that double-count leads. Site script in `assets/`, browser check in `scripts/`, setup steps in `references/`. |
| [image-assets-move](skills/image-assets-move/SKILL.md) | Moves a ported site's images out of `public/` (WordPress uploads and size copies, builder exports, flat image folders) into `src/assets/` so the build optimizes them, renames each after looking at it, rewrites every reference, and keeps every old image URL working with 301 redirects. Scripts in `scripts/`, Astro templates in `assets/astro/`. |

## Install (any computer)

In Claude Code:

```text
/plugin marketplace add sitebuilderone/sbo-skills
/plugin install sbo@sitebuilderone
```

Or from a terminal:

```sh
claude plugin marketplace add sitebuilderone/sbo-skills
claude plugin install sbo@sitebuilderone
```

Restart Claude Code, then run a skill, for example `/sbo:website-checklist`. Claude also picks
the skills up on its own when a request matches them.

This installs for your user, so the skills work in every project on that computer. To add the
plugin to one project only (recorded in that project's settings, so anyone who clones it is
offered the plugin), add `--scope project` to the install command, run from the project folder.

## Get updates

```sh
claude plugin marketplace update sitebuilderone
claude plugin update sbo@sitebuilderone
```

Then restart Claude Code. You can also turn on auto-update for the marketplace in `/plugin`
→ Marketplaces.

## Editing the skills (maintainer)

The working copy lives at `~/Code/sbo-skills`. Do not keep it in `~/.claude/skills/`: skills
there load on their own as well, so every skill would show up twice.

1. Edit or add skills under `skills/`. A new skill is a folder `skills/<skill-name>/` with a
   `SKILL.md` that has `name` and `description` frontmatter; scripts and reference files go in
   the same folder. Add new skills to the table above.
2. Try the change without installing anything:

   ```sh
   claude --plugin-dir ~/Code/sbo-skills
   ```

   That session loads this folder as the `sbo` plugin.
3. Check the manifests:

   ```sh
   claude plugin validate ~/Code/sbo-skills
   ```

4. Commit and push:

   ```sh
   cd ~/Code/sbo-skills && git add -A && git commit -m "<skill>: <change>" && git push
   ```

5. On each computer, including this one, pull the new version and restart Claude Code (see
   [Get updates](#get-updates)):

   ```sh
   claude plugin marketplace update sitebuilderone
   claude plugin update sbo@sitebuilderone
   ```

### Layout

```text
.claude-plugin/
  marketplace.json   marketplace "sitebuilderone", lists the plugin
  plugin.json        plugin "sbo"
skills/
  <skill-name>/SKILL.md
```

This repo is public. Keep client names, quotes, site details and credentials out of it,
including in examples.
