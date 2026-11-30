# Health Ingest Token Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans (Native, or its Native with reviews variant) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let Health Auto Export POST metrics through the Cloudflare Access gate via a token-checked `POST /api/ingest/health`.

**Architecture:** A pure helper decides the auth outcome from the `Authorization` header and `HEALTH_INGEST_TOKEN`. `src/server.ts` adds the route and reuses the existing `/api/health` POST handling. Cloudflare bypasses Access for `/api/ingest/*` only.

**Tech Stack:** Bun, TypeScript, bun:test, SQLite, Cloudflare Access.

**Spec:** `docs/superpowers/specs/2026-11-30-health-ingest-token-design.md`

## Global Constraints

- Route: `POST /api/ingest/health`. Any other method gets 405.
- Header: `Authorization: Bearer <token>`, compared in constant time with `HEALTH_INGEST_TOKEN`.
- `HEALTH_INGEST_TOKEN` unset or blank: 404. Missing or wrong token: 401.
- `/api/health` behavior is unchanged.
- Comments only for constraints the code can't show (clean-code rule).

## Review Focus

- A `Bearer` header with different casing or extra spaces (`bearer  abc`) should still authenticate if the token matches. Test in Task 1.
- A token of different length must give 401 without throwing (`timingSafeEqual` throws on a length mismatch). Test in Task 1.
- A whitespace-only `HEALTH_INGEST_TOKEN` counts as unset (404), never as a valid empty token. Test in Task 1.
- A valid token with a non-JSON body gives 400, the same as `/api/health`. Test in Task 1.
- A valid token with a body that has no metrics gives 400 with the existing error message. Test in Task 1.

---

### Task 1: Token-checked ingest route

**Files:**
- Create: `src/ingest-auth.ts`
- Create: `test/ingest-auth.test.ts`
- Modify: `src/server.ts:431-458` (extract the POST body handling into a shared function; add the new route next to it)
- Modify: `test/server.test.ts` (add `HEALTH_INGEST_TOKEN: "test-ingest-token"` to the spawn `env`; add route tests)
- Modify: `.env.example`, `README.md` ("Health metrics" section)

**Interfaces:**
- Produces: `export function checkIngestAuth(authorization: string | null, token: string | undefined): 200 | 401 | 404` in `src/ingest-auth.ts`.

- [ ] **Step 1: Write the failing unit tests** in `test/ingest-auth.test.ts`:

```ts
import { expect, test } from "bun:test";
import { checkIngestAuth } from "../src/ingest-auth";

test("404 when no token is configured", () => {
  expect(checkIngestAuth("Bearer x", undefined)).toBe(404);
  expect(checkIngestAuth("Bearer x", "   ")).toBe(404);
});
test("401 for a missing, malformed or wrong token", () => {
  expect(checkIngestAuth(null, "secret")).toBe(401);
  expect(checkIngestAuth("secret", "secret")).toBe(401);
  expect(checkIngestAuth("Bearer nope", "secret")).toBe(401);
  expect(checkIngestAuth("Bearer secretsecret", "secret")).toBe(401);
});
test("200 for a matching bearer token, tolerant of scheme case and spacing", () => {
  expect(checkIngestAuth("Bearer secret", "secret")).toBe(200);
  expect(checkIngestAuth("bearer   secret ", " secret")).toBe(200);
});
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `bun test test/ingest-auth.test.ts`
Expected: FAIL, module `../src/ingest-auth` not found.

- [ ] **Step 3: Implement `checkIngestAuth`** in `src/ingest-auth.ts`. Trim the configured token. Parse the header with `/^bearer\s+(.+)$/i` and trim the captured value. Compare with `crypto.timingSafeEqual` on UTF-8 buffers, returning 401 first when the lengths differ.

- [ ] **Step 4: Run the unit tests**

Run: `bun test test/ingest-auth.test.ts`
Expected: 3 pass.

- [ ] **Step 5: Write the failing route tests** in `test/server.test.ts`, after adding `HEALTH_INGEST_TOKEN: "test-ingest-token"` to the spawn `env`:

```ts
const sample = { data: { metrics: [{ name: "resting_heart_rate", units: "count/min", data: [{ date: "2026-11-01 00:00:00 -0600", qty: 58 }] }] } };
const ingest = (auth: string | null, body: string) => fetch(base + "/api/ingest/health", {
  method: "POST", body,
  headers: { "Content-Type": "application/json", ...(auth ? { Authorization: auth } : {}) },
});

test("ingest rejects a missing or wrong token", async () => {
  expect((await ingest(null, JSON.stringify(sample))).status).toBe(401);
  expect((await ingest("Bearer wrong", JSON.stringify(sample))).status).toBe(401);
});
test("ingest stores metrics with a valid token", async () => {
  const res = await ingest("Bearer test-ingest-token", JSON.stringify(sample));
  expect(res.status).toBe(200);
  expect((await res.json() as any).imported).toBeGreaterThan(0);
});
test("ingest answers 400 for a bad body, like /api/health", async () => {
  expect((await ingest("Bearer test-ingest-token", "not json")).status).toBe(400);
  const empty = await ingest("Bearer test-ingest-token", JSON.stringify({ data: { metrics: [] } }));
  expect(empty.status).toBe(400);
  expect((await empty.json() as any).error).toBe("No recognisable Health Auto Export metrics in body");
});
test("ingest only accepts POST", async () => {
  expect((await fetch(base + "/api/ingest/health")).status).toBe(405);
});
```

- [ ] **Step 6: Run them and confirm they fail**

Run: `bun test test/server.test.ts`
Expected: the four ingest tests fail (route missing); the rest pass.

- [ ] **Step 7: Add the route** in `src/server.ts`. Move the body of the existing `/api/health` POST branch into `async function importHealth(req: Request): Promise<Response>` and call it from both routes. For `/api/ingest/health`: non-POST gets `json({ error: "Method not allowed" }, 405)`; then `checkIngestAuth(req.headers.get("authorization"), process.env.HEALTH_INGEST_TOKEN)`, mapping 404 to `json({ error: "Not found" }, 404)` and 401 to `json({ error: "Unauthorized" }, 401)`; otherwise `importHealth(req)`.

- [ ] **Step 8: Run the targeted tests and typecheck**

Run: `bun test test/ingest-auth.test.ts test/server.test.ts && bun run typecheck`
Expected: all pass, no type errors.

- [ ] **Step 9: Document it.** In `.env.example`, after the feedback block, add:

```
# Optional token for POST /api/ingest/health, the route Health Auto Export uses
# through a Cloudflare Access bypass. Leave blank to disable the route.
HEALTH_INGEST_TOKEN=
```

In `README.md`'s "Health metrics" section, add a short "Remote ingest" paragraph: set `HEALTH_INGEST_TOKEN`, point Health Auto Export's REST API automation at `<public url>/api/ingest/health` with the header `Authorization: Bearer <token>`, and bypass Access for `/api/ingest/*` only.

- [ ] **Step 10: Commit**

```bash
git add src/ingest-auth.ts test/ingest-auth.test.ts src/server.ts test/server.test.ts .env.example README.md
git commit -m "server: token-checked POST /api/ingest/health for remote Health Auto Export"
```

### Task 2: Turn it on

**Files:**
- Modify: `.env` (untracked)

- [ ] **Step 1: Set the token.** Run `openssl rand -hex 32` and write `HEALTH_INGEST_TOKEN=<value>` into `.env`, creating the file if needed. Never commit or echo the value into chat.

- [ ] **Step 2: Restart and check locally**

Run: `deck restart training`, then `curl -s -o /dev/null -w '%{http_code}' -X POST https://training.localhost/api/ingest/health -H 'Content-Type: application/json' -d '{}'`
Expected: `401`.

- [ ] **Step 3: Cloudflare bypass.** In Zero Trust → Access → Applications, add a self-hosted application for domain `training.m4tthew.dev`, path `api/ingest`, with one policy: action Bypass, include Everyone. Do it through the Cloudflare API if deck's stored credentials allow it; otherwise hand Matt these steps.

- [ ] **Step 4: Check through the edge**

Run: `curl -s -o /dev/null -w '%{http_code}' -X POST https://training.m4tthew.dev/api/ingest/health -H 'Content-Type: application/json' -d '{}'`
Expected: `401` (it reached the app, not a 302 to Google), and `curl -sI https://training.m4tthew.dev/` still returns 302 to cloudflareaccess.com.

Bun normalizes `..` before the app sees the path, so the edge is the only thing stopping traversal out of the bypass. Each of these must return `302`:

```sh
for p in '/api/ingest/../health' '/api/ingest/%2e%2e/health' '/api/ingest/%2e%2e/%2e%2e/'; do
  curl -s -o /dev/null -w "$p %{http_code}\n" --path-as-is "https://training.m4tthew.dev$p"
done
```

If any returns 200, remove the bypass application immediately.

- [ ] **Step 5: Hand off the phone side.** Tell Matt the URL `https://training.m4tthew.dev/api/ingest/health` and where to find the token in `.env`, to add as `Authorization: Bearer <token>` in Health Auto Export.
