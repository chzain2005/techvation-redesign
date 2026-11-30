/*
 * Shrinks the images already in the CMS image library, in place.
 *
 *   npm run optimize-media
 *
 * New uploads are shrunk automatically (cms/collections/Media.ts); this is
 * for images uploaded before that. File names stay the same, so every page
 * that uses an image keeps working. Images that are already small enough
 * are skipped, so it is safe to run more than once.
 *
 * It works on the database in DATABASE_URI. For the live site (images on
 * Supabase Storage), run it with the production .env values; set
 * NEXT_PUBLIC_SITE_URL so the images can be downloaded.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getPayload } from "payload";
import config from "@payload-config";
import { shrinkImage } from "@/lib/images/shrink-image.mjs";

const payload = await getPayload({ config });
const useS3 = Boolean(process.env.S3_BUCKET);
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
if (useS3 && !siteUrl) throw new Error("Set NEXT_PUBLIC_SITE_URL to download images from the live site.");

async function original(doc: { filename: string; url: string }) {
  if (!useS3) return readFile(path.join(process.env.MEDIA_DIR || "media", doc.filename));
  const response = await fetch(new URL(doc.url, siteUrl));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

const { docs } = await payload.find({ collection: "media", limit: 0, pagination: false, depth: 0, overrideAccess: true });
let shrunk = 0;
let failed = 0;
for (const doc of docs) {
  if (!doc.filename || !doc.url) continue;
  try {
    const input = await original({ filename: doc.filename, url: doc.url });
    // Only to skip images that are already small: the upload hook in
    // cms/collections/Media.ts does the actual shrinking on save.
    const result = await shrinkImage(input);
    if (!result) continue;
    const updated = await payload.update({
      collection: "media",
      id: doc.id,
      data: {},
      file: { data: input, name: doc.filename, mimetype: doc.mimeType ?? "image/png", size: input.length },
      overwriteExistingFiles: true,
      overrideAccess: true,
      // Same file name, so every page keeps working (even cached ones).
      context: { skipRevalidate: true, keepFileName: true },
    });
    if (updated.filename !== doc.filename) throw new Error(`renamed to ${updated.filename}`);
    shrunk++;
    payload.logger.info(`${doc.filename}: ${Math.round(input.length / 1024)} KB -> ${Math.round(result.data.length / 1024)} KB`);
  } catch (error) {
    failed++;
    payload.logger.error(`${doc.filename}: not changed (${error instanceof Error ? error.message : error})`);
  }
}
payload.logger.info(`Done: ${shrunk} of ${docs.length} images made smaller${failed ? `, ${failed} failed` : ""}.`);
process.exit(failed ? 1 : 0);
