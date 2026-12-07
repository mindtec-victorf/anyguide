<p align="center">
  <img src="docs/media/logo.svg" width="112" alt="AnyGuide logo">
</p>

<h1 align="center">AnyGuide</h1>

<p align="center"><b>An illustrated user manual of any web system, written by your AI agent from a few lines of intent.</b></p>

<p align="center">
  <a href="https://github.com/mindtec-victorf/anyguide/actions/workflows/ci.yml"><img src="https://github.com/mindtec-victorf/anyguide/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue.svg" alt="License: AGPL-3.0"></a>
  <br>
  <img src="https://img.shields.io/badge/Windows-supported-0078D6?logo=windows&logoColor=white" alt="Windows">
  <img src="https://img.shields.io/badge/WSL-supported-4E9A06?logo=linux&logoColor=white" alt="WSL">
  <img src="https://img.shields.io/badge/macOS-supported-000000?logo=apple&logoColor=white" alt="macOS">
  <img src="https://img.shields.io/badge/Linux-supported-FCC624?logo=linux&logoColor=black" alt="Linux">
  <br>
  <img src="https://img.shields.io/badge/Claude_Code-plugin-D97757?logo=anthropic&logoColor=white" alt="Claude Code">
  <img src="https://img.shields.io/badge/Codex-CLI-412991?logo=openai&logoColor=white" alt="Codex">
  <img src="https://img.shields.io/badge/Cursor-CLI-000000?logo=cursor&logoColor=white" alt="Cursor">
  <img src="https://img.shields.io/badge/Gemini_CLI-CLI-8E75B2?logo=googlegemini&logoColor=white" alt="Gemini CLI">
  <img src="https://img.shields.io/badge/any_agent-JSON_CLI-555555" alt="Any agent">
</p>

![A help center built by AnyGuide: search, a procedure with numbered screenshots and blurred personal data, the module page with its fields table](docs/media/tour.gif)

Your agent writes what a user does — *click New customer, fill Name, click Save*. AnyGuide runs it
once against your local app, writes each sentence, takes one screenshot per screen with personal data
blurred, and builds a help center and a PDF. Host it anywhere, or serve it behind your system's login.

- **Cheap to write.** About ten lines of intent per procedure, no prose and no selectors. The
  sentences come from a voice file.
- **Fast.** A screen map answers in ~110 ms from the cache; a procedure goes from intent to site and
  PDF in ~4 s, and a rebuild skips what did not change.
- **Real screens.** Cropped screenshots with numbered fields and the click, taken from your app.
- **Safe screenshots.** E-mails, document numbers, phones, cards and names are blurred before every shot.
- **Any stack.** A static folder: Laravel, Django, Express, nginx, an `<iframe>`, S3 or Pages.
- **Stays current.** `anyguide check` tells which procedures' screens changed.

## How it works

![1. The agent writes intent: click New customer, fill Name and Email, select Status, click Save. 2. AnyGuide runs it once in a headless browser and shoots the screen with the fields numbered and the click marked. 3. It publishes a help center and an A4 PDF.](docs/media/how.png)

## Personal data stays out

Screenshots come from a real app with real data. Before every shot, AnyGuide blurs it in the page:
e-mails, CPF/CNPJ, phone and card numbers, names in name columns, the signed-in user and any
selector you add. Values the guide types itself stay readable. If blurring fails, the screenshot is
not taken and the build stops.

![The same customer list, as the app shows it and as it appears in the guide: names, e-mails, phones and the signed-in user blurred](docs/media/privacy.png)

## Install

```bash
npm i -g playwright && npx playwright install --only-shell chromium
git clone https://github.com/mindtec-victorf/anyguide && cd anyguide && npm link
```

In Claude Code, add the plugin instead:

```
/plugin marketplace add mindtec-victorf/anyguide
/plugin install anyguide@anyguide
```

## Use

**From any agent:** tell it to read [SKILL.md](skills/guide/SKILL.md) and run `anyguide <command> --json`.
Claude Code reads it on its own.

![An AI agent maps the form, writes the procedure as intent, runs anyguide build and shows the article it produced](docs/media/agent.gif)

**From the command line:**

```bash
anyguide init                      # userguide/guide.yaml: set system.name and system.base
anyguide map /customers/new        # the names to use as targets
anyguide build                     # userguide/site/ and userguide/site/manual.pdf
anyguide place                     # how to serve it behind your login, and the menu link
```

Between `map` and `build`, write a module and list it in `guide.yaml` (`modules: [customers]`):

```yaml
title: Customers
blocks:
  - procedure:
      id: create-customer
      title: Create a customer
      start: /customers
      steps:
        - click: New customer
        - fill: { Name: Maria Souza, Email: maria@acme.com }
        - click: Save
      result: The customer appears in the list.
  - fields: { route: /customers/new }
```

Or record it: `anyguide record create-customer --start /customers` opens a window and writes the
steps as you go.

**In CI:** with the app running at `system.base`, fail the job when a screen in the guide changed:

```yaml
- run: npm i -g playwright && npx playwright install --only-shell chromium
- run: git clone --depth 1 https://github.com/mindtec-victorf/anyguide "$RUNNER_TEMP/anyguide"
- run: node "$RUNNER_TEMP/anyguide/skills/guide/scripts/anyguide.js" check
```

`check` exits 6 and names the procedures whose screens changed, with the `anyguide build --only …`
that updates them.

## Works on

Windows, WSL, macOS and Linux. Requires Node.js 22.13 or newer.

## Learn more

- [SKILL.md](skills/guide/SKILL.md): the full reference — blocks, steps, capture, exit codes.
- [docs/reference.md](docs/reference.md): output, theming, hosting, performance.
- [CONTRIBUTING.md](CONTRIBUTING.md): how to help.

## License

The code is licensed under the [AGPL-3.0](LICENSE): anyone may use, study, change and redistribute it.

Anyone who offers the software as a network service, changed or not, must publish the source code of their changes under the AGPL.

A commercial license is available for companies that cannot use the AGPL or want other terms. To ask for one, open an issue in this repository titled "Commercial license".
