# Contributing

```sh
npm install
npx playwright install chromium
npm test
npm run dev      # showcase at http://localhost:4173
```

| Command | Does |
| --- | --- |
| `npm run typecheck` | Types for the library, site and tests |
| `npm run test:unit` | Color, gradient, timing and platform logic |
| `npm run test:browser` | Real pages in a real browser |
| `npm run size` | Fails above 13 kB gzipped |
| `npm run bench` | Cost of reading both edges |
| `npm run check:package` | Package exports and types |

## Reporting a bar that looks wrong

Automated tests can't see browser bars, so device reports are the most useful contribution. Please include the device, OS and browser versions, light or dark mode, a screenshot, and the output of `JSON.stringify([bar.state, bar.support])`.

## Changing browser rules

Link the source file or a device test for any claim in `docs/browser-support.md`, and say which one it is.

## Releasing

1. Update `version` in `package.json` and `CHANGELOG.md`.
2. Publish a GitHub release. The workflow publishes to npm, using an `NPM_TOKEN` repository secret.
