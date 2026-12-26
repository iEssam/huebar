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
| `npm run size` | Fails above 15 kB gzipped, or 8.5 kB for the light edition |
| `npm run bench` | Cost of a read and of a scrolling frame, for both editions |
| `npm run check:package` | Package exports and types |

## Reporting a bar that looks wrong

Automated tests can't see browser bars, so device reports are the most useful contribution. Please include the device, OS and browser versions, light or dark mode, a screenshot, and the output of `JSON.stringify([bar.state, bar.support])`.

## Changing browser rules

Link the source file or a device test for any claim in `docs/browser-support.md`, and say which one it is.

## Releasing

GitHub Actions publishes to npm with [trusted publishing](https://docs.npmjs.com/trusted-publishers). npm accepts a short-lived identity from `release.yml` in this repository, so there is no npm token to store or rotate.

1. Update `version` in `package.json` with `npm version <version> --no-git-tag-version`, add the version to `CHANGELOG.md`, and merge.
2. Run the **Release** workflow by hand from the Actions tab. It runs every check and signs in to npm, but never publishes.
3. Publish a GitHub release tagged `v<version>`. The workflow stops if the tag and `package.json` disagree.

Renaming `release.yml` or this repository breaks publishing until the trusted publisher is updated in the package's settings on npm:

```sh
npm trust list huebar
npm trust revoke huebar --id=<id>
npm trust github huebar --repo iEssam/huebar --file release.yml --allow-publish
```
