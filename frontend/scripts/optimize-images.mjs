/*
 * Shrinks the images in /public/assets in place (same names, same links).
 *
 *   npm run optimize-images
 *
 * Run it after adding images to /public. tests/unit/images.test.ts fails
 * when an image is too large, and tells you to run this.
 *
 * Images uploaded in the CMS are shrunk automatically on upload (see
 * cms/collections/Media.ts); for images already in the CMS, use
 * `npm run optimize-media`.
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { MAX_WIDTH, shrinkImage } from "../lib/images/shrink-image.mjs";

// Only /public/assets: the files at the top of /public (favicon, app icons,
// social share image) must stay exactly as they are.
const ROOT = path.resolve(import.meta.dirname, "../public/assets");
const IMAGE = /\.(png|jpe?g|webp)$/i;
// Logos are shown small (at most a few hundred pixels wide).
const maxWidthFor = (file) => (file.includes(`${path.sep}logos${path.sep}`) ? 800 : MAX_WIDTH);

async function* imageFiles(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* imageFiles(full);
    else if (IMAGE.test(entry.name)) yield full;
  }
}

let before = 0;
let after = 0;
for await (const file of imageFiles(ROOT)) {
  const input = await readFile(file);
  const result = await shrinkImage(input, { maxWidth: maxWidthFor(file) });
  before += input.length;
  after += result ? result.data.length : input.length;
  if (!result) continue;
  await writeFile(file, result.data);
  const kb = (n) => `${Math.round(n / 1024)} KB`;
  console.log(`${path.relative(ROOT, file)}: ${kb(input.length)} -> ${kb(result.data.length)}`);
}
console.log(`\nTotal: ${(before / 1048576).toFixed(1)} MB -> ${(after / 1048576).toFixed(1)} MB`);
