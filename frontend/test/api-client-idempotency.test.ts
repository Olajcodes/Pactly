import { test } from "node:test";
import assert from "node:assert/strict";

import { apiPost, ApiError } from "../src/api/client.js";

const covered = [
  "/bookings/booking-1/lock",
  "/bookings/booking-1/fund",
  "/bookings/booking-1/submit",
  "/bookings/booking-1/reschedule",
  "/bookings/booking-1/balance/pay",
  "/bookings/booking-1/balance/submit",
  "/me/provider/cash-out",
  "/me/provider/cash-out/withdrawal-1/submit",
  "/bookings/booking-1/dispute",
  "/bookings/booking-1/release",
  "/admin/bookings/booking-1/resolve",
];

test("each covered POST sends a fresh action key; uncovered POSTs do not", async () => {
  const original = globalThis.fetch;
  const sent: Array<{ url: string; key: string | undefined }> = [];
  globalThis.fetch = async (input, init) => {
    sent.push({ url: String(input), key: (init?.headers as Record<string, string>)["Idempotency-Key"] });
    return Response.json({ ok: true });
  };
  try {
    for (const path of covered) await apiPost(path, {}, "token");
    await apiPost("/auth/assertion/verify", {}, "token");
    assert.deepEqual(sent.map((entry) => entry.url), [...covered, "/auth/assertion/verify"].map((path) => `/api${path}`));
    assert.equal(sent.at(-1)?.key, undefined);
    assert.equal(new Set(sent.slice(0, -1).map((entry) => entry.key)).size, covered.length);
    assert.ok(sent.slice(0, -1).every((entry) => entry.key && entry.key.length <= 128));
  } finally { globalThis.fetch = original; }
});

test("a network retry reuses its action key, then a new action gets a fresh key", async () => {
  const original = globalThis.fetch;
  const keys: string[] = [];
  globalThis.fetch = async (_input, init) => {
    keys.push((init?.headers as Record<string, string>)["Idempotency-Key"]);
    // The first attempt and its one internal resend both lose the connection.
    if (keys.length <= 2) throw new Error("connection lost");
    return Response.json({ ok: true });
  };
  try {
    await assert.rejects(
      apiPost("/bookings/booking-2/balance/pay", {}, "token", { retryDelayMs: 1 }),
      (error: unknown) => error instanceof ApiError && error.failureKind === "unknown-outcome",
    );
    await apiPost("/bookings/booking-2/balance/pay", {}, "renewed-token");
    await apiPost("/bookings/booking-2/balance/pay", {}, "renewed-token");
    assert.equal(keys.length, 4);
    assert.equal(keys[0], keys[1]);
    assert.equal(keys[1], keys[2], "the user's retry reuses the key");
    assert.notEqual(keys[2], keys[3]);
  } finally { globalThis.fetch = original; }
});

test("a request the backend does not deduplicate is never resent after an unknown outcome", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error("connection lost");
  };
  try {
    await assert.rejects(
      apiPost("/bookings/hold", { providerId: "p" }, "token", { retryDelayMs: 1 }),
      (error: unknown) => error instanceof ApiError && error.failureKind === "unknown-outcome",
    );
    assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});

test("an in-progress response preserves the key for a later retry", async () => {
  const original = globalThis.fetch;
  const keys: string[] = [];
  globalThis.fetch = async (_input, init) => {
    keys.push((init?.headers as Record<string, string>)["Idempotency-Key"]);
    return keys.length === 1
      ? Response.json({ code: "IDEMPOTENCY_IN_PROGRESS", message: "Retry shortly." }, { status: 409 })
      : Response.json({ ok: true });
  };
  try {
    await assert.rejects(apiPost("/bookings/booking-3/submit", { signedXdr: "xdr" }, "token"),
      (error: unknown) => error instanceof ApiError && error.code === "IDEMPOTENCY_IN_PROGRESS");
    await apiPost("/bookings/booking-3/submit", { signedXdr: "xdr" }, "token");
    assert.equal(keys[0], keys[1]);
  } finally { globalThis.fetch = original; }
});
