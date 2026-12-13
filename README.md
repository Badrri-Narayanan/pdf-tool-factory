# PDF Tool Factory

A private, client-side PDF and image toolkit that runs entirely in the browser and installs as an offline PWA.

- **Images to PDF** - combine JPEG, PNG, WebP, GIF, BMP and HEIC/HEIF photos into one PDF (page size, orientation, margins, quality), optionally shrunk to fit a file size limit in the same step.
- **Scan to PDF** - photograph paper pages; the page edges are found automatically (and can be adjusted), the page is straightened, and a Document, Greyscale or Colour look cleans it up. Optional file size limit.
- **Merge PDFs** - join several PDFs in the order you choose.
- **Compress PDF** - Light, Medium or Maximum (Ghostscript, downloaded on demand) compression, or "Fit a size limit" to shrink only as much as an upload form needs.
- **Organize PDF** - reorder, rotate and delete pages from a thumbnail grid, extract selected pages, or split into files of N pages.
- **PDF to images** - save chosen pages as PNG or JPG at screen, standard or print resolution. Very large pages are drawn at a resolution phones can handle.
- **Page numbers & watermark** - number pages (with a start number and an option to skip a cover page), add a diagonal watermark, and a header or footer with `{page}` and `{total}` placeholders. Text stays upright on rotated pages.
- **Fill in a PDF form** - fill text fields, checkboxes, radio buttons, dropdowns and lists, optionally locking (flattening) the answers.
- **Password-protect or unlock** - encrypt a PDF with AES-256 so it needs a password to open, or remove a password you know (qpdf, downloaded on first use).
- **Sign a PDF** - draw a signature or type your name in a handwriting style, then drag and resize it on any page, as many times as needed. The signature is stamped into the page as an image.
- **Resize & convert images** - shrink, resize and rotate photos, or convert between JPG, PNG and WebP (HEIC becomes JPG). An optional file size limit picks the best quality and size that fits.
- **Remove photo location** - strip GPS, camera details and other hidden metadata. JPG, PNG and WebP are cleaned without re-encoding, so quality is unchanged and photos stay upright.

Results can be passed straight to another tool with **Continue with** (for example Scan → Sign → Compress), without downloading in between. Files are handed over in memory only.

Tools that produce several files also offer **Download all as ZIP**. The ZIP is built in the browser without compressing again, since PDFs and photos are already compressed.

## Privacy model

Files are processed on your device. Nothing is uploaded.

- No network requests after load other than the app's own same-origin assets: no CDNs, web fonts or analytics.
- A strict Content-Security-Policy is applied as a meta tag in the built `index.html`, as a header from `vite preview`, and via `public/_headers` for static hosts.
- Files stay in memory; they are never written to localStorage, IndexedDB or Cache Storage.
- The Playwright e2e suite fails if any non-same-origin request is made or the CSP is violated, and `npm run check:privacy` scans the build output for external URLs.

## Requirements

Node >= 22.13 (required by pdfjs-dist 6).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the build (with the CSP header) |
| `npm test` | Unit tests (Vitest browser mode, Chromium) |
| `npm run test:e2e` | Playwright end-to-end tests (builds and previews on :4173) |
| `npm run check:privacy` | Scan the build for external URLs |
| `npm run verify` | Lint, unit tests, build, privacy check and e2e |

`public/vendor/ghostscript/` and `public/vendor/qpdf/` are generated from `node_modules` by the `pre*` scripts (`predev`, `prebuild`, `pretest`) and are not committed. Both engines are downloaded only when a tool needs them, then cached for offline use.

## Deployment

Build with `npm run build` and serve `dist/` from any static host. Use a host that honours `public/_headers` (Cloudflare Pages, Netlify) so Web Workers also receive the CSP. Hosts without custom headers, such as GitHub Pages, only get the meta-tag CSP, which does not cover workers. HTTPS is required for install, offline use and sharing.

This repo deploys to GitHub Pages through `.github/workflows/deploy.yml` on every push to `main` (Settings → Pages → Source: GitHub Actions). The workflow builds, runs the privacy check, and publishes `dist/`. The app uses relative paths and a hash router, so it works under the `/pdf-tool-factory/` sub-path.

## Third-party licences

- Ghostscript (wasm, `@jspawn/ghostscript-wasm`): AGPL-3.0. Fine for personal self-hosting; revisit before distributing.
- qpdf (wasm, `@jspawn/qpdf-wasm`): Apache-2.0
- libheif-js: LGPL-3.0
- pdf-lib: MIT
- pdf.js (pdfjs-dist): Apache-2.0
