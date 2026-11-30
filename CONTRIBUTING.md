# Contributing to AnyGuide

Thanks for helping. AnyGuide turns a few lines of intent into an illustrated user manual of any web
system.

## Ground rules

- **Nothing internal.** No real company, client, hostname, user or credential in the repo or in an
  issue. Use `acme.com` and `localhost`.
- **English only**, in code, docs and commits.
- **No comments** in code other than a function's one-line purpose.
- **A test for every change**, written to fail first.

## Running the tests

Requires Node.js 22.13 or newer and Playwright (`npm i -g playwright && npx playwright install --only-shell chromium`).

```bash
npm test
```

Tests run against a local demo app (`test/fixtures/app.js`) in temporary directories.

## Layout

```
skills/guide/SKILL.md             the agent-facing reference
skills/guide/scripts/anyguide.js  the CLI
skills/guide/scripts/lib/
  source.js     guide and module files
  voice.js      step sentences
  lint.js       structure and wording
  domap.js      screen map and structural hash
  resolve.js    target by accessible name
  censor.js     blur of sensitive data
  capture.js    one run per procedure, one shot per screen state
  render.js     static site
  pdf.js        print view and PDF
  check.js      change detection
  record.js     recording in a browser window
  author.js     writing procedures into modules
  place.js      hosting and embed snippets
  legacy.js     devkit user-guide 0.6 import
skills/guide/assets/              site CSS and JS, print CSS
skills/guide/themes/neutral/      default theme
skills/guide/voices/neutral-en.json  default voice
perf/budgets.js                   performance budgets
```

## Help wanted

- Voices for other languages (`voices/*.json`).
- Hosting snippets for **Rails**, **ASP.NET**, **Spring** and **Next.js**.
- Steps inside **iframes** and across **tabs**.
- Short **videos** of a procedure next to its screenshots.

Open an issue to claim an item, so work is not duplicated.

## Pull requests

Small and focused, with tests. By contributing you agree to license your work under the PolyForm Shield License 1.0.0.
