/*
 * Rate limiting for the website forms (server only).
 *
 * Visitors are told apart by a one-way hash of their IP address (the IP
 * itself is never stored). Form submissions are counted in the database,
 * so the limit holds across all of Vercel's servers; the calendar's
 * "which times are booked" lookups use a small in-memory counter.
 */
import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import type { Payload } from "payload";

/** Submissions allowed per visitor: a short burst, and a daily total. */
const LIMITS = [
  { windowMs: 10 * 60 * 1000, max: 5 },
  { windowMs: 24 * 60 * 60 * 1000, max: 30 },
];

export const TOO_MANY = "Too many requests from your connection. Please wait a few minutes and try again.";

/**
 * A one-way hash of the visitor's IP address. Requests without an IP share
 * one "unknown" fingerprint, so they are rate limited together instead of
 * not at all.
 */
export async function visitorHash() {
  const list = await headers();
  const ip = (list.get("x-forwarded-for") ?? "").split(",")[0].trim() || list.get("x-real-ip") || "unknown";
  return createHash("sha256")
    .update(`${ip}|${process.env.PAYLOAD_SECRET ?? ""}`)
    .digest("hex")
    .slice(0, 32);
}

/** Whether this visitor has sent too many forms recently. */
export async function overFormLimit(payload: Payload, hash: string) {
  if (!hash) return false;
  for (const { windowMs, max } of LIMITS) {
    const { totalDocs } = await payload.count({
      collection: "form-submissions",
      where: {
        and: [
          { visitor: { equals: hash } },
          { createdAt: { greater_than: new Date(Date.now() - windowMs).toISOString() } },
        ],
      },
      overrideAccess: true,
    });
    if (totalDocs >= max) return true;
  }
  return false;
}

/* In-memory limiter for cheap, read-only lookups (per server instance). */
const hits = new Map<string, number[]>();

export function overLookupLimit(hash: string, max = 60, windowMs = 60 * 1000) {
  if (!hash) return false;
  const now = Date.now();
  const recent = (hits.get(hash) ?? []).filter((time) => now - time < windowMs);
  recent.push(now);
  hits.set(hash, recent);
  if (hits.size > 5000) hits.clear(); // keep memory bounded
  return recent.length > max;
}

/*
 * Sign-in limiter for the CMS (login, forgot-password, reset-password), per
 * visitor and per server instance. Payload already locks an account after
 * 5 wrong passwords; this also stops one connection from trying many
 * accounts, flooding "forgot password" emails or keeping admins locked out.
 * Kept apart from the calendar counter so flooding one can't reset the other.
 */
export const AUTH_LIMIT = { max: 10, windowMs: 15 * 60 * 1000 };
const authHits = new Map<string, number[]>();

export function overAuthLimit(hash: string, now = Date.now()) {
  const { max, windowMs } = AUTH_LIMIT;
  const recent = (authHits.get(hash) ?? []).filter((time) => now - time < windowMs);
  recent.push(now);
  authHits.set(hash, recent);
  if (authHits.size > 5000) {
    // Forget only visitors whose attempts are all old, so active ones stay counted.
    for (const [key, times] of authHits) if (now - times[times.length - 1] >= windowMs) authHits.delete(key);
  }
  return recent.length > max;
}
