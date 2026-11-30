# Health ingest through the Access gate

## Why

Health Auto Export on Matt's phone POSTs daily metrics to `/api/health`. Since
deck put Cloudflare Access (Google sign-in) in front of `training.m4tthew.dev`
around Nov 6, those POSTs get a 302 to the Google login and no health data has
landed since Nov 2. The app never had its own auth; the gate lives at the edge,
so the app alone can't let a machine client through.

## Goals

- Health Auto Export can deliver metrics again from outside the house.
- Machine access is scoped to ingesting health data, nothing else.
- The token lives in the app's `.env` and rotates by editing it.

## Non-goals

- Changing deck or adding service tokens to it (a possible later home).
- Opening any read endpoint to the internet.
- Auth for the app's browser pages: they stay behind Google sign-in.

## Approaches

1. **Cloudflare service token.** No app code, but it opens every route, and
   `deck access` owns the Access app and may wipe the extra rule.
2. **Bypass one path, token checked in the app.** Picked by Matt: scoped to
   one endpoint, token under the app's control.
3. **Service tokens in deck.** Right long-term, but it's work in another repo.

## Design

- **New route `POST /api/ingest/health`.** It does exactly what
  `POST /api/health` does today (same parser, same response). Any other method
  gets a 405.
- **Token check.** The route requires `Authorization: Bearer <token>`, compared
  in constant time against `HEALTH_INGEST_TOKEN` from `.env`. A missing or
  wrong token gets a 401. If `HEALTH_INGEST_TOKEN` is unset, the route answers
  404, so an unconfigured install exposes nothing.
- **A dedicated path, not `/api/health` itself.** Cloudflare bypass rules can't
  be limited to one HTTP method, so bypassing `/api/health` would also expose
  its GET, which returns all stored health data. The new path has no GET.
- **`/api/health` is unchanged.** Local `curl` imports from the README keep
  working, and the path stays behind the gate.
- **Cloudflare.** Add a self-hosted Access application for
  `training.m4tthew.dev/api/ingest/*` with a single Bypass policy (Everyone).
  Access applies the most specific path, so the rest of the host keeps Google
  sign-in.
- **Health Auto Export.** Point the REST API automation at
  `https://training.m4tthew.dev/api/ingest/health` and add the header
  `Authorization: Bearer <token>`.
- **Docs.** Add `HEALTH_INGEST_TOKEN` to `.env.example` and a short README note
  on remote ingest.

## Left to the builder

- Tests in `test/server.test.ts`: 404 when unset, 401 for a missing or wrong
  token, 200 with a valid token and body, 405 for GET.
- Generating the token (`openssl rand -hex 32`) and writing it to `.env`, then
  `deck restart training`.
- The Cloudflare bypass app: through the API if deck's stored credentials
  allow it, otherwise as dashboard steps for Matt.
