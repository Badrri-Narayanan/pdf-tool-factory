# PDF Tool Factory

A private PDF and image toolkit that runs entirely in your browser and installs as an offline app (PWA). Files are processed on your device. Nothing is uploaded.

**Use it:** https://badrri-narayanan.github.io/pdf-tool-factory/

Free and open source under the [GNU AGPL-3.0](LICENSE).

## Tools

### Make PDFs

- **Images → PDF** - combine JPEG, PNG, WebP, GIF, BMP and HEIC/HEIF photos into one PDF, choosing page size, orientation, margins and quality. It can also shrink the PDF to fit a file size limit in the same step.
- **Scan to PDF** - photograph paper pages with your phone:
  - the page edges are found automatically, and you can adjust the corners
  - each page is straightened
  - a Document (black and white), Greyscale or Colour look cleans it up
  - optional page size and file size limit
- **Merge PDFs** - join several PDFs in the order you choose.

### Change PDFs

- **Compress PDF** - Light, Medium or Maximum compression (Maximum uses Ghostscript, downloaded on demand). "Fit a size limit" shrinks only as much as an upload form needs.
- **Organize PDF** - reorder, rotate and delete pages from a thumbnail grid, extract selected pages, or split into files of N pages.
- **Page numbers & watermark**:
  - number pages, with a start number and an option to skip a cover page
  - add a diagonal watermark
  - add a header or footer, with `{page}` and `{total}` placeholders
  - text stays upright on rotated pages
- **Fill in a PDF form** - fill text fields, checkboxes, radio buttons, dropdowns and lists. You can lock (flatten) the answers.
- **PDF → images** - save chosen pages as PNG or JPG at screen, standard or print resolution.

### Sign and secure

- **Sign a PDF** - draw a signature, or type your name in a handwriting style, then drag and resize it on any page as many times as needed. The signature is stamped into the page as an image. It is not a certificate-based digital signature.
- **Password-protect or unlock** - encrypt a PDF with AES-256 so it needs a password to open, or remove a password you know. Uses qpdf, downloaded on first use.

### Photos

- **Resize & convert images** - shrink, resize and rotate photos, or convert between JPG, PNG and WebP (HEIC becomes JPG). An optional file size limit picks the best quality that fits.
- **Remove photo location** - strip GPS, camera details and other hidden metadata. JPG, PNG and WebP are cleaned without re-encoding, so quality is unchanged and photos stay upright.

### Across tools

- **Continue with** - pass a result straight to another tool without downloading it first, for example Scan → Add page numbers → Add a password. Files are handed over in memory only.
- **Download all as ZIP** - for tools that produce several files. The ZIP is built in the browser without compressing again, since PDFs and photos are already compressed.

## Privacy model

- **No outside requests:** after the app loads, it only requests its own same-origin files. There are no CDNs, web fonts or analytics.
- **Engines are served by the app itself:** the wasm engines (Ghostscript and qpdf) come from the app's own origin, are downloaded only when a tool needs them, and are cached for offline use.
- **Strict security policy:** a Content-Security-Policy is applied as a meta tag in the built `index.html`, as a header from `vite preview`, and through `public/_headers` for static hosts.
- **Files stay in memory:** they are never written to localStorage, IndexedDB or Cache Storage. That includes files passed between tools with Continue with.
- **No camera permission:** Scan to PDF uses the phone's normal photo picker (`capture="environment"`), so the app never asks for camera access or streams video.
- **Checked automatically:**
  - the Playwright e2e suite fails if any request leaves the app's origin or the CSP is violated
  - `npm run check:privacy` scans the build output for external URLs

## Known limits

- **Latin text only** in page numbers, watermarks, headers, footers and form answers. The built-in PDF fonts only cover Latin text, so other scripts are refused with a clear message.
- **Password protection** sets a password to open the file. It does not set separate printing or copying permissions.
- **Scan to PDF** finds the page best when the paper is lighter than the surface it lies on. Otherwise, adjust the corners by hand.
- **Files the browser can't hold:** very large files can run out of memory on phones.

See [PLANNED_FEATURES.md](PLANNED_FEATURES.md) for what's next and what still needs checking by hand.

## Getting started

Requires Node >= 22.13 (needed by pdfjs-dist 6).

```bash
npm ci
```

```bash
npm run dev
```

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the build (with the CSP header) |
| `npm test` | Unit tests (Vitest browser mode, Chromium) |
| `npm run test:e2e` | Playwright end-to-end tests, desktop and mobile (builds and previews on :4173) |
| `npm run check:privacy` | Scan the build for external URLs |
| `npm run verify` | Lint, unit tests, build, privacy check and e2e (what CI runs) |

`public/vendor/ghostscript/` and `public/vendor/qpdf/` are copied from `node_modules` by `scripts/copy-engines.mjs`. The `predev`, `prebuild` and `pretest` hooks run it, and the folders are not committed.

## Project structure

| Folder | What's in it |
| --- | --- |
| `src/app/` | Routes, the home page and `tools.ts`, the single list of tools (also used for Continue with) |
| `src/tools/<tool>/` | One folder per tool page |
| `src/core/` | The PDF and image work itself (pdf-lib, Ghostscript, qpdf, scan geometry and filters), with unit tests next to each file |
| `src/workers/` | Web Workers that run the core functions off the main thread, one fresh worker per job |
| `src/lib/` | Hooks and helpers: file lists, worker jobs, pdf.js loading, ZIP, size limits, the in-memory hand-off |
| `src/components/` | Shared UI: drop zone, option groups, result panels, Continue with |
| `e2e/` | Playwright tests, including the privacy guard |

## Testing notes

- **Unit tests** run in a real Chromium page (Vitest browser mode), so canvas, workers, pdf.js and the wasm engines behave as they do in the app.
- **E2E tests** run against the production build on a desktop and a mobile (Pixel 7) profile. On mobile, drawing uses real touch events, because Chromium's phone emulation doesn't turn mouse presses into `pointerdown`.
- **New dependencies in tests:** if a unit test starts importing a dependency that isn't listed in `optimizeDeps.include` in `vitest.config.ts`, add it there. Otherwise Vite finds it mid-run on a cold cache (as in CI) and reloads the test page, and unrelated test files fail to import.

## Deployment

- **Any static host:** build with `npm run build` and serve `dist/`. Prefer a host that honours `public/_headers` (Cloudflare Pages, Netlify), so Web Workers also get the CSP. Hosts without custom headers, such as GitHub Pages, only get the meta-tag CSP, which does not cover workers.
- **HTTPS** is required for installing the app, offline use and sharing.
- **CI:** `.github/workflows/ci.yml` runs `npm run verify` on every push and pull request.
- **GitHub Pages:** `.github/workflows/deploy.yml` deploys on every push to `main` (Settings → Pages → Source: GitHub Actions). It builds, runs the privacy check, and publishes `dist/`. The app uses relative paths and a hash router, so it works under the `/pdf-tool-factory/` sub-path.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, the privacy rules every change must keep, and the pull request checklist. Please report security problems privately, as described in [SECURITY.md](SECURITY.md). Everyone taking part is expected to follow the [code of conduct](CODE_OF_CONDUCT.md).

## Licence

Copyright © 2026 Badrri Narayanan S.

This program is free software: you can redistribute it and/or modify it under the terms of the [GNU Affero General Public License](LICENSE), version 3 or (at your option) any later version. It is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY.

The AGPL also covers running a modified copy as a website: if you host a changed version for others to use, you must offer them its source code. The app's footer links to the source for this reason.

## Third-party licences

- Ghostscript (wasm, `@jspawn/ghostscript-wasm`): AGPL-3.0, the same licence as this project
- qpdf (wasm, `@jspawn/qpdf-wasm`): Apache-2.0
- libheif-js: LGPL-3.0
- pdf-lib: MIT
- pdf.js (pdfjs-dist): Apache-2.0
