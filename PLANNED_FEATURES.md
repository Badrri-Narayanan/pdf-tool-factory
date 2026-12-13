# Planned Features

What v1 doesn't do yet. Every item must keep the core promise: files are processed on the device and never uploaded.

Items are grouped by priority: **Next** is the most useful for the effort, **Later** is worth doing, and **Someday** is a nice-to-have.

## New tools

### Next

- **Android share target:** "Share → PDF Tool Factory" from the gallery, through the web app manifest's `share_target`. Remove photo location and Scan to PDF are natural first targets. The in-memory hand-off in `src/lib/handoff.ts` can receive the shared files.
- **OCR:** make scanned PDFs searchable with tesseract.js. It's a large download, so load it only when used. Scan to PDF would be the obvious place to offer it.

### Someday

- **Redaction:** truly remove text and images, not just cover them with black boxes.
- **Edit metadata:** title, author and subject.
- **Compare two PDFs.**
- **Multiple pages per sheet, or booklet printing.**
- **Crop and flatten pages.**
- **Passport / ID photo maker:** several photos on one printable sheet.
- **Receipt bundler:** a month of receipt photos into one PDF for expense claims.

## Improvements to existing tools

These came up during code review and were deliberately left out of v1.

- **Keep error marks on files:** a file's red error mark currently disappears when you edit the list, and comes back only on the next run.
  - Fix: store per-file errors in `useFileList` state instead of deriving them from the last job (`applyJobError` in `src/lib/fileList.ts`).
- **Download the Maximum engine only once:** on the very first visit the 16 MB Ghostscript engine can download twice. Progress also jumps ahead when the server compresses the download.
  - Fix: load the wasm through Emscripten's `instantiateWasm` hook with a single streamed fetch, and consider `clientsClaim` in the service worker.
- **Lighter on phones when many files are added:** every PDF is read and parsed at the same time, and photo previews are full resolution.
  - Fix: check files one at a time, and use small downscaled thumbnails.
- **Lossless rotation:** rotating a photo at Original quality redraws it on a canvas. Very large photos (over about 16.7 MP) can come out blank on iPhones.
  - Fix: rotate the PDF page instead of the image, which is lossless and avoids the canvas.
- **Clearer error when Maximum runs out of memory:** this currently says the file is damaged. It should say the device ran out of memory.
- **Compress more image types:** Light and Medium skip black-and-white scan formats (JBIG2, CCITT) and some compressed image layouts. They also drop colour profiles when re-encoding.
- **Dropped files:** files dropped onto the page skip the file picker's type filter. They're caught later, but could be filtered right away.
- **Size limit with Maximum compression:** "Fit a size limit" only re-encodes images, so text-heavy or vector PDFs can stay over the limit. Ghostscript could be tried as a last step when the image steps aren't enough.
- **Sign a PDF extras:**
  - remember the signature on this device, but only if the user opts in, since files and signatures are never stored today
  - add today's date or initials next to the signature
  - a page thumbnail strip, to jump straight to a page in long documents
  - an option to sign with real digital signatures (certificates), which needs a different approach from stamping an image
- **Page numbers & watermark extras:** a live preview of the first page; more positions for page numbers; a font that covers non-Latin scripts. The built-in PDF fonts only write Latin text, so other scripts are refused with a clear message today.
- **Fill in PDF forms extras:** fonts for non-Latin answers (same limit as above); show the page beside the fields; XFA-only forms (some government forms) have no fillable fields that pdf-lib can see.
- **Password protection extras:** separate permissions (block printing, copying or editing) with an owner password. Only an open password is set today, because restrictions mean little when the owner and open passwords are the same.
- **Scan to PDF extras:**
  - reorder pages
  - a live camera view with automatic capture when the page is steady
  - better edge detection on light tables, since it currently relies on the paper being lighter than what it lies on
  - rotate a page by 90°
- **PDF → images in a worker:** pages are drawn on the main thread, because pdf.js needs a canvas. At print resolution, long PDFs can make the page stutter. pdf.js with `OffscreenCanvas` in a worker would avoid that.
- **Remove location from HEIC without converting:** HEIC photos are currently saved as JPG, because their metadata can't be edited in place yet.

## Quality and tech debt

- Type-check `vitest.config.ts`, `playwright.config.ts` and `e2e/**` by adding them to a tsconfig.
- Catch security-policy violations inside Web Workers in the e2e privacy guard, not just on the page.
- Make the e2e security-policy test compare the whole policy, not one directive.
- Strengthen `scripts/check-privacy.mjs`. It misses `XMLHttpRequest`, `new Request(...)` and URLs built from variables. The Content-Security-Policy remains the real guarantee.
- Add tests for:
  - grayscale and colour-profile images in compression
  - error paths in the image and compress workers
  - the "file removed while still being checked" case in `useFileList`
  - rotation direction, not just dimensions
- UI polish:
  - add iPhone safe-area padding and a stacking order to the mobile action bar
  - keep the progress bar's value between 0 and 100%
  - make labels unique when two files have the same name
  - use consistent keyboard focus styles
  - fix the drag overlay flicker in Safari
- CI:
  - avoid running twice on PR branches (push + pull_request)
  - avoid building twice in `npm run verify`

## Deployment

- **Full security policy for workers:** GitHub Pages can't send custom headers, so the policy is applied by a meta tag, which doesn't cover Web Workers. Moving to Cloudflare Pages or Netlify would serve `public/_headers` and close that gap.

## Still to check by hand

- Convert a real iPhone HEIC photo in Chrome or Firefox, and run it through Remove photo location.
- Run Remove photo location on a real phone photo with GPS, and check the location is gone in a metadata viewer.
- Run Maximum compression on a phone.
- Install the app on iPhone and Android, use it offline, and try the Share button.
- Open a "Download all as ZIP" file on Windows, iPhone (Files app) and Android, including a file with an accented name.
- Draw a signature with a finger on iPhone and Android, and check the page doesn't scroll while drawing.
- Check typed signatures on Windows, macOS, iPhone and Android: each uses its own handwriting font, so they look different.
- Open a signed PDF in Adobe Acrobat, macOS Preview and Chrome, including a rotated page.
- Scan real documents with iPhone and Android cameras, in poor light and on a light-coloured table, and check the detected corners.
- Open a password-protected PDF in Acrobat, macOS Preview, Chrome and a phone's PDF viewer.
- Fill a real government or bank form, and check the answers show in Acrobat and Preview.
