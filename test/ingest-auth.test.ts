import { expect, test } from "bun:test";
import { checkIngestAuth, checkIngestRequest } from "../src/ingest-auth";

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
test("an unconfigured route answers 404 to every method, before any 405", () => {
  expect(checkIngestRequest("GET", null, undefined)).toBe(404);
  expect(checkIngestRequest("GET", "Bearer secret", "secret")).toBe(405);
  expect(checkIngestRequest("POST", null, "secret")).toBe(401);
  expect(checkIngestRequest("POST", "Bearer secret", "secret")).toBe(200);
});
