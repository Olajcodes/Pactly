import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  apiGet,
  apiPost,
  ApiError,
  parseRetryAfterHeader,
  subscribeRetryNotice,
} from "../src/api/client.js";

type Call = { url: string; method: string; headers: Record<string, string>; body?: string };
type Handler = (call: Call) => Response | Promise<Response>;

const originalFetch = globalThis.fetch;

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function installFetch(handler: Handler): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries((init.headers ?? {}) as Record<string, string>)) {
      headers[key.toLowerCase()] = value;
    }
    const call: Call = {
      url: typeof input === "string" ? input : input.toString(),
      method: init.method ?? "GET",
      headers,
      body: typeof init.body === "string" ? init.body : undefined,
    };
    calls.push(call);
    return handler(call);
  }) as typeof fetch;
  return calls;
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function setOnline(value: boolean): () => void {
  const nav = { onLine: value };
  const targets: object[] = [globalThis];
  if (typeof window !== "undefined") targets.push(window);
  const saved = targets.map((target) => Object.getOwnPropertyDescriptor(target, "navigator"));
  for (const target of targets) {
    Object.defineProperty(target, "navigator", { configurable: true, value: nav });
  }
  return () => {
    targets.forEach((target, index) => {
      const descriptor = saved[index];
      if (descriptor) Object.defineProperty(target, "navigator", descriptor);
      else delete (target as { navigator?: unknown }).navigator;
    });
  };
}

function eventTarget(): EventTarget {
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") return window;
  const target = new EventTarget();
  (globalThis as unknown as { window?: EventTarget }).window = target;
  return target;
}

test("parseRetryAfterHeader reads seconds and HTTP dates", () => {
  assert.equal(parseRetryAfterHeader("2"), 2000);
  assert.equal(parseRetryAfterHeader("0.5"), 500);
  const now = Date.UTC(2026, 0, 1, 0, 0, 0);
  assert.equal(parseRetryAfterHeader(new Date(now + 3000).toUTCString(), now), 3000);
  assert.equal(parseRetryAfterHeader("not-a-date"), undefined);
});

test("GET has a timeout and classifies it as unavailable", async () => {
  let aborted = false;
  globalThis.fetch = (async (_input: RequestInfo | URL, init: RequestInit = {}) => {
    return new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => {
        aborted = true;
        reject(new DOMException("aborted", "AbortError"));
      });
    });
  }) as typeof fetch;

  await assert.rejects(
    apiGet("/slow", undefined, { timeoutMs: 25, retries: 0 }),
    (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, "TIMEOUT");
      assert.equal(error.failureKind, "unavailable");
      return true;
    },
  );
  assert.equal(aborted, true);
});

test("an aborted request rejects with an aborted error and never sends", async () => {
  const calls = installFetch(() => jsonResponse({ ok: true }));
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(apiGet("/providers", undefined, { signal: controller.signal }), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, "ABORTED");
    assert.equal(error.aborted, true);
    assert.equal(error.retryable, false);
    assert.equal(error.failureKind, "not-sent");
    return true;
  });
  assert.equal(calls.length, 0);
});

test("failure classes: refused carries the server code", async () => {
  installFetch(() => jsonResponse({ code: "SLOT_UNAVAILABLE", message: "That slot is gone." }, 409));
  await assert.rejects(apiGet("/bookings/x", undefined, { retries: 0 }), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.failureKind, "refused");
    assert.equal(error.code, "SLOT_UNAVAILABLE");
    assert.equal(error.status, 409);
    assert.equal(error.retryable, false);
    return true;
  });
});

test("GET retries once on 502/503/504 and honours Retry-After", async () => {
  let count = 0;
  const calls = installFetch(() => {
    count += 1;
    if (count === 1) return jsonResponse({ code: "ESCROW_UNAVAILABLE", message: "Busy." }, 503, { "retry-after": "0.01" });
    return jsonResponse({ providers: [] });
  });
  const startedAt = Date.now();
  const result = await apiGet<{ providers: unknown[] }>("/providers", undefined, { retries: 1 });
  const elapsed = Date.now() - startedAt;
  assert.deepEqual(result, { providers: [] });
  assert.equal(calls.length, 2);
  assert.ok(elapsed >= 8, `expected Retry-After wait, saw ${elapsed}ms`);
});

test("GET unavailable after retries throws an unavailable ApiError", async () => {
  installFetch(() => jsonResponse({ code: "ESCROW_UNAVAILABLE", message: "Busy." }, 503));
  await assert.rejects(apiGet("/providers", undefined, { retries: 1, retryDelayMs: 1 }), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.failureKind, "unavailable");
    assert.equal(error.code, "ESCROW_UNAVAILABLE");
    return true;
  });
});

test("a state-changing request reuses its idempotency key across an unknown-outcome retry", async () => {
  let count = 0;
  const calls = installFetch(() => {
    count += 1;
    if (count === 1) throw new TypeError("Failed to fetch");
    return jsonResponse({ txHash: "abc" });
  });
  const result = await apiPost<{ txHash: string }>("/bookings/b1/submit", { signedXdr: "x" }, "tok", {
    retryDelayMs: 1,
  });
  assert.equal(result.txHash, "abc");
  assert.equal(calls.length, 2);
  const firstKey = calls[0]!.headers["idempotency-key"];
  const secondKey = calls[1]!.headers["idempotency-key"];
  assert.ok(firstKey, "must send an idempotency key");
  assert.equal(firstKey, secondKey, "retry must reuse the same key");
});

test("an unknown outcome is reported honestly after its retry", async () => {
  const calls = installFetch(() => {
    throw new TypeError("Failed to fetch");
  });
  await assert.rejects(
    apiPost("/bookings/b1/fund", {}, "tok", { retryDelayMs: 1 }),
    (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.failureKind, "unknown-outcome");
      assert.equal(error.code, "OUTCOME_UNKNOWN");
      assert.equal(error.retryable, true);
      return true;
    },
  );
  assert.equal(calls.length, 2);
  assert.equal(calls[0]!.headers["idempotency-key"], calls[1]!.headers["idempotency-key"]);
  assert.equal(String(errorMessage(calls)).includes("untouched"), false);
});

function errorMessage(calls: Call[]): string {
  return calls.map((call) => call.body ?? "").join(" ");
}

test("identical in-flight POSTs collapse into one request", async () => {
  let release: (() => void) | undefined;
  const calls = installFetch(async () => {
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    return jsonResponse({ ok: true });
  });
  const first = apiPost<{ ok: boolean }>("/bookings/b1/lock", { rebuild: false }, "tok");
  const second = apiPost<{ ok: boolean }>("/bookings/b1/lock", { rebuild: false }, "tok");
  await new Promise((resolve) => setTimeout(resolve, 5));
  release?.();
  const [a, b] = await Promise.all([first, second]);
  assert.deepEqual(a, { ok: true });
  assert.deepEqual(b, { ok: true });
  assert.equal(calls.length, 1);
});

test("an offline POST is classified as not-sent and not retried", async () => {
  const restore = setOnline(false);
  const calls = installFetch(() => jsonResponse({ ok: true }));
  try {
    await assert.rejects(apiPost("/bookings/b1/lock", {}, "tok"), (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.failureKind, "not-sent");
      assert.equal(error.code, "OFFLINE");
      return true;
    });
    assert.equal(calls.length, 0);
  } finally {
    restore();
  }
});

test("429 waits for Retry-After, notifies the user, then retries once", async () => {
  let count = 0;
  const calls = installFetch(() => {
    count += 1;
    if (count === 1) return jsonResponse({ code: "TOO_MANY_HOLDS", message: "Slow down." }, 429, { "retry-after": "0.01" });
    return jsonResponse({ bookingId: "b1" });
  });
  const notices: string[] = [];
  const unsubscribe = subscribeRetryNotice((notice) => notices.push(notice.code));
  try {
    const result = await apiPost<{ bookingId: string }>("/bookings/hold", { providerId: "p1" }, "tok");
    assert.equal(result.bookingId, "b1");
    assert.equal(calls.length, 2);
    assert.deepEqual(notices, ["RATE_LIMITED"]);
    assert.equal(calls[0]!.headers["idempotency-key"], calls[1]!.headers["idempotency-key"]);
  } finally {
    unsubscribe();
  }
});

test("a second 429 is refused with the server's code", async () => {
  const calls = installFetch(() => jsonResponse({ code: "TOO_MANY_HOLDS", message: "Slow down." }, 429, { "retry-after": "0" }));
  await assert.rejects(apiPost("/bookings/hold", {}, "tok"), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.failureKind, "refused");
    assert.equal(error.code, "TOO_MANY_HOLDS");
    assert.equal(error.status, 429);
    return true;
  });
  assert.equal(calls.length, 2);
});

test("an HTML proxy answer becomes an unavailable INVALID_RESPONSE", async () => {
  installFetch(
    () =>
      new Response("<html><body>Bad gateway</body></html>", {
        status: 502,
        headers: { "content-type": "text/html" },
      }),
  );
  await assert.rejects(apiGet("/providers", undefined, { retries: 0 }), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, "INVALID_RESPONSE");
    assert.equal(error.failureKind, "unavailable");
    return true;
  });
});

test("a download request has no JSON body and reports its filename", async () => {
  installFetch(
    () =>
      new Response("a,b\n1,2\n", {
        status: 200,
        headers: { "content-disposition": 'attachment; filename="bookings.csv"' },
      }),
  );
  const { apiDownload } = await import("../src/api/client.js");
  const { blob, filename } = await apiDownload("/me/provider/bookings/export", "tok");
  assert.equal(filename, "bookings.csv");
  assert.equal(await blob.text(), "a,b\n1,2\n");
});

test("offline GETs queue and resume when the connection returns", async () => {
  const restore = setOnline(false);
  const target = eventTarget();
  const calls = installFetch(() => jsonResponse({ categories: [] }));
  try {
    const notices: string[] = [];
    const unsubscribe = subscribeRetryNotice((notice) => notices.push(notice.code));
    const pending = apiGet<{ categories: unknown[] }>("/categories", undefined, { retries: 0 });
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(calls.length, 0, "must not send while offline");
    const nav = { onLine: true };
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: nav });
    if (typeof window !== "undefined") Object.defineProperty(window, "navigator", { configurable: true, value: nav });
    target.dispatchEvent(new Event("online"));
    const result = await pending;
    unsubscribe();
    assert.deepEqual(result, { categories: [] });
    assert.equal(calls.length, 1);
    assert.deepEqual(notices, ["OFFLINE"]);
  } finally {
    restore();
  }
});
