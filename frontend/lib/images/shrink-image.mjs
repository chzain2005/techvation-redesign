/*
 * Makes an image file smaller while keeping it looking the same.
 *
 * The site does NOT use Vercel's image optimizer (see next.config.ts), so
 * every image is sent to the browser exactly as stored. This keeps the
 * stored files a sensible size:
 *
 *   - wider than `maxWidth` pixels -> scaled down (never up)
 *   - JPEG photos -> re-compressed (quality 80)
 *   - PNG with transparency (logos, cut-outs) -> stays PNG, max compression
 *   - PNG without visible transparency (photos saved as .png) -> JPEG data when that
 *     is at least half the size. Browsers read the data, not the file name,
 *     so the name and every link to it stay the same.
 *
 * Used for /public/assets (scripts/optimize-images.mjs) and for every image
 * uploaded in the CMS (cms/collections/Media.ts).
 *
 * Returns the smaller file, or null when it would not be at least 10%
 * smaller (the file is then left as it is). Animated images are skipped.
 */
import sharp from "sharp";

export const MAX_WIDTH = 1920;

/**
 * @param {Buffer} input
 * @param {{ maxWidth?: number }} [options]
 * @returns {Promise<{ data: Buffer, format: "jpeg" | "png" | "webp" } | null>}
 */
export async function shrinkImage(input, { maxWidth = MAX_WIDTH } = {}) {
  const meta = await sharp(input).metadata();
  if ((meta.pages ?? 1) > 1) return null; // animated GIF/WebP
  if (!["jpeg", "png", "webp"].includes(meta.format ?? "")) return null;

  const base = () =>
    sharp(input)
      .rotate() // apply the camera's rotation before the EXIF data is dropped
      .resize({ width: maxWidth, withoutEnlargement: true });

  let best = null;
  const consider = (data, format) => {
    if (!best || data.length < best.data.length) best = { data, format };
  };

  if (meta.format === "jpeg") {
    consider(await base().jpeg({ quality: 80, mozjpeg: true }).toBuffer(), "jpeg");
  } else if (meta.format === "webp") {
    consider(await base().webp({ quality: 80 }).toBuffer(), "webp");
  } else {
    const png = await base().png({ compressionLevel: 9 }).toBuffer();
    consider(png, "png");
    // Some PNGs have a transparency channel that no pixel uses: treat as photos.
    const opaque = !meta.hasAlpha || (await sharp(input).stats()).isOpaque;
    if (opaque) {
      const jpeg = await base().jpeg({ quality: 80, mozjpeg: true }).toBuffer();
      if (jpeg.length < png.length / 2) best = { data: jpeg, format: "jpeg" };
    }
  }

  return best && best.data.length < input.length * 0.9 ? best : null;
}
