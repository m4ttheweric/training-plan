import { timingSafeEqual } from "node:crypto";

// An unset token answers 404 so an unconfigured install exposes no ingest route at all.
export function checkIngestAuth(authorization: string | null, token: string | undefined): 200 | 401 | 404 {
  const expected = token?.trim();
  if (!expected) return 404;
  const supplied = /^bearer\s+(.+)$/i.exec(authorization?.trim() ?? "")?.[1]?.trim();
  if (!supplied) return 401;
  const a = Buffer.from(supplied, "utf8");
  const b = Buffer.from(expected, "utf8");
  // timingSafeEqual throws on unequal lengths.
  if (a.length !== b.length) return 401;
  return timingSafeEqual(a, b) ? 200 : 401;
}

export function checkIngestRequest(method: string, authorization: string | null, token: string | undefined): 200 | 401 | 404 | 405 {
  const auth = checkIngestAuth(authorization, token);
  if (auth === 404) return 404;
  if (method !== "POST") return 405;
  return auth;
}
