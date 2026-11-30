import type { CollectionBeforeOperationHook, CollectionConfig } from "payload";
import { shrinkImage } from "@/lib/images/shrink-image.mjs";
import { anyone, signedIn } from "../access";
import { revalidateCollection } from "../hooks";

const EXTENSIONS = { jpeg: ".jpg", png: ".png", webp: ".webp" } as const;

/**
 * Makes every uploaded image a sensible size before it is saved. The site
 * sends images exactly as stored (there is no Vercel image optimizer, see
 * next.config.ts), so a 5 MB photo would otherwise be a 5 MB download.
 *
 * The file name gets the extension of the new format, except when
 * `context.keepFileName` is set (scripts/optimize-media.ts shrinks images
 * already in use, and their links must stay the same).
 */
const shrinkUpload: CollectionBeforeOperationHook = async ({ args, operation, req, context }) => {
  const file = req.file;
  if ((operation !== "create" && operation !== "update") || !file?.data) return args;
  const result = await shrinkImage(file.data);
  if (!result) return args;
  file.data = result.data;
  file.size = result.data.length;
  file.mimetype = `image/${result.format}`;
  if (!context?.keepFileName) file.name = file.name.replace(/\.[^.]*$/, "") + EXTENSIONS[result.format];
  return args;
};

/**
 * Every image on the site. Locally files are saved in /frontend/media; in
 * production they go to Supabase Storage (see payload.config.ts).
 */
export const Media: CollectionConfig = {
  slug: "media",
  labels: { singular: "Image", plural: "Image library" },
  admin: {
    group: "Settings",
    defaultColumns: ["filename", "alt", "updatedAt"],
    description: "Every image used on the website. You can also upload new images straight from any image field.",
  },
  access: { read: anyone, create: signedIn, update: signedIn, delete: signedIn },
  upload: {
    // Local uploads folder (also used to avoid duplicate file names). MEDIA_DIR
    // can point elsewhere, e.g. an empty folder when uploading to the cloud.
    staticDir: process.env.MEDIA_DIR || "media",
    // Photos only: SVG files are refused because they can contain scripts.
    mimeTypes: ["image/png", "image/jpeg", "image/webp", "image/avif", "image/gif"],
    focalPoint: true,
    // No resizeOptions/formatOptions here: shrinkUpload does that job, and
    // Payload's own versions would rename files and compress photos twice.
  },
  hooks: { ...revalidateCollection("media"), beforeOperation: [shrinkUpload] },
  fields: [
    {
      name: "alt",
      label: "Short description of the image",
      type: "text",
      admin: { description: 'e.g. "Team meeting in the Islamabad office". Helps Google and visitors who use screen readers.' },
    },
  ],
};
