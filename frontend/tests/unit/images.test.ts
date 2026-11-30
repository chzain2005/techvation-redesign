/*
 * Images must never depend on Vercel's image optimizer: its monthly quota
 * ran out once and every image that was not cached yet vanished from the
 * site ("402 Payment required"). Instead the stored files are kept small.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";
import { Media } from "@/cms/collections/Media";

const ASSETS = path.resolve(import.meta.dirname, "../../public/assets");
const MAX_BYTES = 800 * 1024;
const MAX_WIDTH = 1920;

async function imageFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile() && /\.(png|jpe?g|webp|gif|avif)$/i.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

describe("images", () => {
  it("are not sent through Vercel's image optimizer", () => {
    expect(nextConfig.images?.unoptimized).toBe(true);
    expect(nextConfig.images?.loader ?? "default").toBe("default");
  });

  it("uploaded in the CMS are shrunk, keeping the name when asked", async () => {
    const [shrinkUpload] = Media.hooks?.beforeOperation ?? [];
    expect(shrinkUpload).toBeTypeOf("function");
    const photo = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 40 } } })
      .png()
      .toBuffer();
    const upload = async (context: Record<string, unknown>) => {
      const file = { data: photo, name: "photo.png", mimetype: "image/png", size: photo.length };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a minimal hook call
      await shrinkUpload({ args: {}, operation: "create", req: { file }, context } as any);
      return file;
    };

    const renamed = await upload({});
    expect(renamed.size).toBeLessThan(photo.length);
    expect((await sharp(renamed.data).metadata()).width).toBe(MAX_WIDTH);
    expect(renamed.name).toBe("photo.jpg");

    expect((await upload({ keepFileName: true })).name).toBe("photo.png");
  }, 60_000);

  it("in /public/assets are small enough to send as they are (else run `npm run optimize-images`)", async () => {
    const tooBig: string[] = [];
    for (const file of await imageFiles(ASSETS)) {
      const data = await readFile(file);
      const { width = 0 } = await sharp(data).metadata();
      if (data.length > MAX_BYTES || width > MAX_WIDTH) {
        tooBig.push(`${path.relative(ASSETS, file)} (${Math.round(data.length / 1024)} KB, ${width}px wide)`);
      }
    }
    expect(tooBig).toEqual([]);
  });
});
