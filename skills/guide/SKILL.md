---
name: guide
description: >
  Use when a web system needs an illustrated user manual, help center or step-by-step guide with real
  screenshots — "document how to use the system", "user guide", "help pages", "manual with prints",
  "update the help after this change". The agent writes short intent steps (click Save, fill Name);
  AnyGuide runs them once against the local app, writes each sentence, shoots one cropped screenshot per
  screen state with sensitive data blurred, and builds a static help site plus an A4 PDF that can be
  hosted anywhere or served behind the system's own login. Any stack.
---

# AnyGuide — illustrated user manuals of any web system

`scripts/anyguide.js` (relative to this skill's directory) builds the guide. Every command accepts
`--json` and prints one line `{"schema":"anyguide.<command>/1","ok":…}`. Run it from the system's
repository root; the guide lives in `userguide/` (`--config <dir>` to change).

## Flow

1. `anyguide init` — creates `userguide/guide.yaml`. Set `system.name` and `system.base` (a local URL).
2. `anyguide map <path>` — lists the screen's elements by role and accessible name, one per line.
   Use these names as targets. Cached for 10 minutes, so asking again costs nothing.
3. Write `userguide/<module>.yaml` (blocks below). Write intent, not sentences.
4. `anyguide build` — lint, capture what changed, then `userguide/site/` and `userguide/site/manual.pdf`.
5. `anyguide place` — prints how to serve the site behind the system's login (Laravel, Django, Express,
   nginx) or embed it with an `<iframe>`, and the menu link. Apply it in the system; nothing is written.

A person can record a procedure instead: `anyguide record <id> --start <path> [--module m]` opens a
window; what they do becomes intent steps. `anyguide import <file>` adds an `anyguide.steps/1` file.

## guide.yaml

```yaml
system: { name: Acme CRM, base: http://localhost:8080, url: https://crm.acme.com/help }
modules: [customers, orders]          # one <id>.yaml per module, in this order
storageState: .auth/state.json        # Playwright session file for a signed-in capture
reset: php artisan db:seed --class=GuideSeeder   # runs before each captured procedure
mask: ['.balance']                    # extra selectors to blur
ignore: ['.clock']                    # selectors left out of change detection
theme: ./brand                        # folder copied whole: theme.css, fonts, images, logo.svg|png
voice: ./voice.json                   # step templates, words and labels in the guide's language
viewport: { width: 1280, height: 900 }
site: ../public/help                  # where the site is written (default: site)
```

## Module file

```yaml
title: Customers
summary: Keep the customer base up to date.
blocks:
  - procedure:
      id: create-customer
      title: Create a customer
      start: /customers
      featured: true
      steps:
        - click: New customer
        - fill: { Name: Maria Souza, Email: maria@acme.com }
        - select: { Status: Active }
        - click: Save
          why: The customer is listed right away.
      result: The customer appears in the list.
  - screen: { id: customer-form, title: The customer form, route: /customers/new,
              callouts: [{ target: Status, text: Inactive customers leave the lists. }] }
  - fields: { route: /customers/new }
  - concept: { id: customer, title: What a customer is, definition: A person the team sells to. }
  - admonition: { kind: caution, text: Deleting a customer also deletes their orders. }
  - faq: { items: [{ q: Can I undo a deletion?, a: No. }] }
  - glossary: { terms: [{ term: Lead, definition: A contact not yet a customer. }] }
  - changelog: { entries: [{ version: '1.2', date: '2026-11-01', changes: [Export added.] }] }
```

| Step | Target | Value |
|---|---|---|
| `click`, `hover`, `check`, `show` | accessible name | — |
| `fill`, `select`, `upload` | `{ Label: value }`, several labels in order | text, option label, file path |
| `press` | key, e.g. `Enter` | — |
| `goto` | path on the base origin | — |

- A target is the element's accessible name on screen, in the screen's language. `css:<selector>` is
  accepted for elements without a name; lint warns.
- Extras on a step: `why`, `result`, `text` (replaces the generated sentence), `group` (title for a new
  screenshot), `optional`, `say` (how to describe the value).
- `show` marks an element without acting on it.
- A value `env:NAME` is read from the environment when the step runs and never shown.
- `fields` builds the table from the screen: label, required, format, options.
- `screen` shoots a route once with one numbered badge per callout.

## Capture

- One headless Chromium per build. Only `localhost`, `*.localhost`, private IPv4 and `::1`; navigation
  or a redirect that leaves the base origin is blocked before the request (exit 2).
- Ids of modules and blocks are letters, digits, `-` and `_`. `build` refuses to replace a `site/`
  folder it did not create (`site_not_ours`).
- One WebP per screen state: a new screenshot starts when the URL changes, a dialog opens or the screen's
  structure changes. It is taken before the click that leaves the state, with the fields filled, and
  cropped to the band holding the targets.
- Shadow DOM (open roots) is mapped, targeted and blurred like the page.
- Before every shot, e-mails, CPF/CNPJ, phone and card numbers, names in name columns, the signed-in
  user, selects showing such values and `mask` selectors are blurred in the page. Values the guide types stay visible. If blurring
  fails the build stops with exit 5.
- Steps really run: a Save writes to the local database. Use `reset` to return to a known state.
- A rebuild skips a procedure whose text and visited screens are unchanged; `--fresh` forces it,
  `--only a,b` limits it.

## Errors the agent fixes

`build --json` lists failures with candidates:

```json
{"failed":[{"id":"create-customer","step":4,"reason":"target_missing","candidates":[{"role":"button","name":"Save"}]}]}
```

`target_ambiguous` lists every match; use a more specific name or `css:`. Earlier screenshots of a
failing procedure are kept and the other procedures still build.

## After a change

`anyguide check` maps every screen the guide visited and exits 6 when any changed, with
`update: anyguide build --only <ids>`. Reasons: `structure`, `source` (the procedure was edited),
`settings` (`mask`, viewport or voice changed), `not-captured`. Table rows are left out, so new data
does not count as a change.

## Exit codes

0 ok · 1 lint or step failed · 2 usage or host not allowed · 3 Playwright missing · 4 app down ·
5 blur failed · 6 `check` found changes.

## Requirements

Node.js 22.13+, Playwright (`npm i -g playwright && npx playwright install --only-shell chromium`).
`anyguide doctor` checks them and whether the app answers.
