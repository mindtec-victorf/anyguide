# AnyGuide reference

The agent-facing reference — guide format, steps, capture rules and exit codes — is
[SKILL.md](../skills/guide/SKILL.md). This page holds the rest.

## Output

```
userguide/site/index.html                 help home (or the folder in `site:`): search, topics, common tasks, what's new
userguide/site/<module>/index.html        module: summary, procedures, screens, fields, concepts, FAQ
userguide/site/<module>/<procedure>.html  one article per procedure
userguide/site/shots/*.webp               screenshots, named by content hash
userguide/site/search.json                search index, loaded on first search
userguide/site/manual.pdf                 A4 PDF: cover (with system.url), linked contents, every module
userguide/.anyguide/                      cache: screen maps, step documents, shots (git-ignored)
```

Every link is relative, so the folder works under any path. Add `?embed=1` to hide the site header
inside an `<iframe>`; internal links keep it. Search needs the site to be served over HTTP.

## Theme and voice

`theme: <dir>` in `guide.yaml` points to a folder that is copied whole to `assets/theme/`:
`theme.css`, the fonts and images it references with relative `url()`, and an optional
`logo.svg` or `logo.png`. `theme.css` sets the variables and may restyle any class:

```css
:root {
  --ug-font: Inter, system-ui, sans-serif;
  --ug-ink: #1f3a5f; --ug-text: #26303a; --ug-muted: #5f6b7a; --ug-soft: #f4f6f8; --ug-line: #e2e6ea;
  --ug-accent: #2f80ed; --ug-accent-strong: #1d63c9; --ug-badge-bg: #1d63c9; --ug-badge-fg: #ffffff;
  --ug-hero-bg: #1f3a5f;
}
```

`voice: <file.json>` changes only what it lists over the neutral English voice
(`skills/guide/voices/neutral-en.json`): `locale`, `templates` per action with `{label}` and
`{value}`, `value`, `no_value`, `forbidden` patterns, `max_step_words`, `title_pattern` and `labels`
for the site and PDF.

## The steps format

`anyguide.steps/1` is the document AnyGuide writes per procedure in `.anyguide/steps/` and reads
with `anyguide import`. Any tool can produce it:

```json
{ "schema": "anyguide.steps/1", "id": "create-customer", "title": "Create a customer", "start": "/customers",
  "steps": [ { "action": "fill", "target": { "name": "Name" }, "value": "Maria Souza" },
             { "action": "click", "target": { "role": "button", "name": "Save" } } ] }
```

On import only the intent is kept; `build` takes the screenshots.

## Hosting

`anyguide place [--stack laravel|django|express|nginx|iframe] [--route /help]` prints the code to
serve `userguide/site/` and the menu link. Laravel, Django and Express reuse the system's login; the
nginx location is public. The stack is detected from `artisan`, `manage.py` or an `express`
dependency.

## Moving from devkit user-guide 0.6

```bash
anyguide init
anyguide import-legacy path/to/userguide/modules
```

Each legacy procedure is replayed once by its selectors to learn the accessible names. Selectors
without a name stay as `css:` and are listed in `userguide/legacy-report.json` with dropped features
(video, API reference).

## Performance

Wall time of one `anyguide` process against the local demo app, Node boot included:

| Case | Time |
|------|------|
| `lint` | ~40 ms |
| `map` of a cached screen | ~110 ms |
| `build`, 1 procedure, site and PDF, cold | ~3.5 s |
| `build` with nothing changed | ~2 s |
| `check` | ~2 s |
| Render a 50-module site | < 500 ms |

`perf/budgets.js` holds these budgets and runs with `npm test`.

## Security

- Capture runs only against local addresses and blocks navigation to other origins.
- Sensitive data is blurred in the page before each screenshot; a failure stops the build.
- Recorded password, one-time-code and card fields are written as `env:ANYGUIDE_SECRET`, never as values.
- The site is static and holds no secret; serve it behind the same login as the system.

## Development

```bash
npm test     # unit, browser and CLI tests, then performance budgets
```
