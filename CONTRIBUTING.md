# Contributing

Thanks for helping to improve site-audit-nl! Bijdragen in het Nederlands zijn ook welkom.

## Getting started

```bash
git clone https://github.com/Webpakket-io/site-audit-nl.git
cd site-audit-nl
npm install
npm test
npm run lint
```

Node.js 20 or newer is required. There is no build step: the code is plain JavaScript (ESM) with JSDoc types.

## Ground rules

- **Few dependencies.** The only runtime dependency is `node-html-parser`. `lighthouse` and `chrome-launcher` are optional and loaded with a dynamic import. Everything else uses Node built-ins. Please discuss a new dependency in an issue first.
- **Tests never touch real websites.** Add a fixture under `test/fixtures/` and use the local test server in `test/helpers/server.js`.
- **Both languages.** Every user facing text lives in `src/i18n/nl.js` and `src/i18n/en.js`. A test checks that both files have the same keys and a text for every check.
- **No en dashes or em dashes** in code, docs or reports. Use commas, full stops or brackets. `npm run lint` checks this.
- **Escape everything** that comes from an audited site in reports (`esc()` in HTML, `mdEscape()` in Markdown).

## Adding a check

1. Add the id with its level and scope to `src/checks/registry.js`.
2. Implement it in `src/checks/page.js` (per page, ideally in the pure `analyzePage()` function) or `src/checks/site.js` (whole site).
3. Add a title and detail text to both `src/i18n/nl.js` and `src/i18n/en.js`.
4. Document the id and its `params` in `docs/schema.md`, and add it to the tables in both READMEs.
5. Add tests, and an entry under "Unreleased" in `CHANGELOG.md`.

## Pull requests

- Keep a pull request focused on one change.
- Make sure `npm run lint` and `npm test` pass. CI runs both on Node 20 and 22.
- Describe what changed and why. Screenshots of the HTML report help for visual changes.

## Reporting bugs

Use the issue templates. Please do not post reports of client sites that contain private data; a minimal HTML snippet that reproduces the problem is best.

By contributing you agree that your contribution is licensed under the MIT license of this project, and you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
