# Changelog

## 1.0.2

- **License:** changed from PolyForm Shield 1.0.0 to AGPL-3.0, with a commercial license available.
- `anyguide map` reads only the guide settings, so it works before the modules listed in `guide.yaml` are written.
- README: an agent at work, use from the command line and in CI, concrete timings.
- Capture works with recent Chromium: the base origin gets the local network access permission, so a page served through the capture route reaches its own WebSocket and a React or Next app hydrates.
- The YAML parser ships in `lib/bundled/`: the plugin installer leaves out folders named `vendor`, so the installed plugin failed with `Cannot find module './vendor/js-yaml'`.

## 1.0.1

- Screenshots keep their aspect ratio in the site and the PDF; they were stretched when the column was narrower than the shot.
- A field's number sits on its top-right corner, so it never covers the next field of a two-column form.
- Counts use the singular label for one (`stepCountOne`, `procedureCountOne` in the voice).
- README with the logo, a tour of a generated help center, how a guide is made and the blur before and after.

## 1.0.0

AnyGuide builds an illustrated user manual of any web system from intent steps.

- **Intent steps:** `click: Save`, `fill: { Name: … }`. Targets are accessible names; the sentence of
  each step comes from a voice file.
- **Screen map:** `anyguide map` lists a screen's elements by role and name, cached for ten minutes.
- **Capture:** one run per procedure in one headless Chromium, one cropped WebP per screen state with
  numbered fields and the click. Local addresses only.
- **Blur:** e-mails, document numbers, phones, cards, names in name columns, the signed-in user and
  configured selectors are blurred before every shot; a failure stops the build.
- **Site and PDF:** a static help center, one page per module and procedure, lazy screenshots, search
  loaded on demand, `?embed=1` for iframes, and an A4 PDF from the same content.
- **Fields and screens:** field tables and numbered screen anatomy come from the running screen.
- **Change detection:** `anyguide check` compares the structure of every visited screen; rebuilds skip
  what did not change.
- **Recording and import:** `anyguide record` writes steps from a browser window; `anyguide import`
  reads `anyguide.steps/1`; `anyguide import-legacy` converts devkit user-guide 0.6 modules.
- **Hosting:** `anyguide place` prints the code for Laravel, Django, Express, nginx or an iframe.
