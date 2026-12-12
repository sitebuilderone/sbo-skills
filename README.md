# Claude skills

Personal Claude Code skills, installed at `~/.claude/skills/` (this repo), so every project on
this machine can use them. Branch `master` is the source of truth.

| Skill | What it does |
|---|---|
| [wp-markup-cleanup](wp-markup-cleanup/SKILL.md) | Strips WordPress/page-builder classes, CSS and per-page header/footer files from a ported site, replacing them with a small class vocabulary, and proves the content did not change. Scripts in `scripts/`. |
| [website-checklist](website-checklist/SKILL.md) | Runs a site through its launch or test checklist, one skill per item, and records progress in `docs/website-checklist.md` in the site's repo. |

## Working on a skill from a project

Link the skill into the project, so edits there change this repo directly:

```sh
ln -s ~/.claude/skills/<skill> <project>/.claude/skills/<skill>
echo ".claude/skills/<skill>" >> <project>/.gitignore   # keep it out of the project's git
```

Then commit and push from here:

```sh
cd ~/.claude/skills && git add -A && git commit -m "<skill>: <change>" && git push
```

## On another computer

```sh
git clone https://github.com/sitebuilderone/claude-skills.git ~/.claude/skills
```

(If `~/.claude/skills` already exists, clone elsewhere and move its contents in, keeping any
`synced/` folder the Claude app manages.)
