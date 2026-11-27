/* The CMS REST API (/api/...), used by the admin dashboard. */
import config from "@payload-config";
import "@payloadcms/next/css";
import { REST_DELETE, REST_GET, REST_OPTIONS, REST_PATCH, REST_POST, REST_PUT } from "@payloadcms/next/routes";
import { overAuthLimit, TOO_MANY, visitorHash } from "@/lib/forms/rate-limit";

/** Sign-in requests, limited per visitor (see overAuthLimit). */
const SIGN_IN = /\/api\/users\/(login|forgot-password|reset-password)\/?$/;

const restPost = REST_POST(config);

export const GET = REST_GET(config);
export const POST = async (request: Request, args: Parameters<typeof restPost>[1]) => {
  if (SIGN_IN.test(new URL(request.url).pathname) && overAuthLimit(await visitorHash())) {
    return Response.json({ errors: [{ message: TOO_MANY }] }, { status: 429 });
  }
  return restPost(request, args);
};
export const DELETE = REST_DELETE(config);
export const PATCH = REST_PATCH(config);
export const PUT = REST_PUT(config);
export const OPTIONS = REST_OPTIONS(config);
