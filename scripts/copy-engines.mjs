import { cp, mkdir } from 'node:fs/promises';

// The wasm engines are loaded at runtime from public/vendor/, only by the tools that need them.
const ENGINES = [
  { from: 'node_modules/@jspawn/ghostscript-wasm', to: 'public/vendor/ghostscript', files: ['gs.mjs', 'gs.js', 'browser.js', 'gs.wasm', 'LICENSE'] },
  { from: 'node_modules/@jspawn/qpdf-wasm', to: 'public/vendor/qpdf', files: ['qpdf.mjs', 'qpdf.js', 'browser.js', 'qpdf.wasm', 'LICENSE'] },
];

for (const { from, to, files } of ENGINES) {
  await mkdir(to, { recursive: true });
  for (const file of files) await cp(`${from}/${file}`, `${to}/${file}`);
}
