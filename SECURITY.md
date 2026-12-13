# Security policy

## Reporting a vulnerability

Please don't open a public issue for security problems. Report them privately through GitHub instead: on the repository's **Security** tab, choose **Report a vulnerability**.

Useful things to include:

- what an attacker could do, for example read a user's file, make the app send data off the device, or run script in the page
- steps or a file that reproduces it, with the browser and device
- whether it affects the live site, a local build, or both

You'll get a reply within a week. Fixes for confirmed issues are released as soon as they're ready, and reporters are credited unless they'd rather not be.

## Scope

In scope:

- the app's own code
- its Content-Security-Policy and service worker
- how it handles the files you give it

For problems in a bundled library (pdf.js, pdf-lib, Ghostscript, qpdf, libheif), please also report them to that project.

Only the latest version, on the `main` branch and the live site, gets fixes.
