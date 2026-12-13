# Contributing

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## The one rule: files never leave the device

Everything this app does happens in the browser. A change can't be merged if it:

- sends a file, or anything about one, over the network
- loads code, fonts or styles from another site (no CDNs, web fonts or analytics)
- stores a file in localStorage, IndexedDB or Cache Storage

New libraries must be bundled, or served from `public/vendor/` like the Ghostscript and qpdf engines. The e2e suite fails on any request that leaves the app's own origin, and `npm run check:privacy` scans the build.

## Getting set up

You need Node 22.13 or newer.

```bash
npm ci
```

```bash
npx playwright install chromium
```

```bash
npm run dev
```

## Before opening a pull request

```bash
npm run verify
```

This runs lint, the unit tests (in Chromium), the build, the privacy check, and the e2e tests on desktop and mobile. CI runs the same command.

- **Keep each pull request to one change**, with tests that cover it. Unit tests sit next to the code (`src/**/*.test.ts`); user-facing flows go in `e2e/`.
- **New dependencies in unit tests:** if a test starts importing a dependency through React code, add it to `optimizeDeps.include` in `vitest.config.ts`. The README's testing notes explain why.
- **UI changes:** check them on a phone-sized screen too. Every control needs a label that a screen reader can announce, and touch targets need to be at least 44 px.
- **Words in the app** are short and plain, in British spelling, and say what happens to the user's file.
- **Commits and PR titles** use a type prefix, such as `feat:`, `fix:`, `docs:` or `chore:`.

## Adding a tool

1. Put the work itself in `src/core/` as plain functions with unit tests. Run it in a worker in `src/workers/`, using `exposeJob`.
2. Add the page in `src/tools/<tool>/`. Reuse `ToolLayout`, `DropZone`, `ResultPanel` and the other shared components.
3. Register it in `src/app/tools.ts` and add a route in `src/app/App.tsx`. That also puts it on the home page and in "Continue with". To accept files from other tools, call `useIncomingFile` or `useIncomingFiles`.
4. Add an e2e spec, and update the README and `PLANNED_FEATURES.md`.

## Licence

This project is licensed under the [GNU AGPL-3.0](LICENSE) (or any later version). By contributing, you agree that your contribution is licensed the same way.
