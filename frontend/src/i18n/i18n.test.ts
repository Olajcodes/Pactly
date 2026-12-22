import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError } from "../api/client.js";
import { normaliseTryInput, tryToUsdcSmallestUnit } from "../lib/money.js";
import { buildReleaseMailto } from "../lib/releaseMailto.js";
import { describeApiError } from "./apiErrors.js";
import {
  createTranslator,
  detectLocale,
  interpolate,
  translate,
  translatePlural,
} from "./catalogue.js";
import { createFormatters } from "./format.js";
import { catalogues, en, tr } from "./messages.js";

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]!).sort();
}

test("English and Turkish catalogues have the same keys", () => {
  assert.deepEqual(Object.keys(tr).sort(), Object.keys(en).sort());
  assert.deepEqual(Object.keys(catalogues.tr).sort(), Object.keys(catalogues.en).sort());
});

test("English and Turkish catalogues use the same placeholders for each key", () => {
  for (const key of Object.keys(en) as Array<keyof typeof en>) {
    assert.deepEqual(
      placeholders(tr[key]),
      placeholders(en[key]),
      `placeholder mismatch for ${key}`,
    );
  }
});

test("catalogue values are non-empty in both languages", () => {
  for (const key of Object.keys(en) as Array<keyof typeof en>) {
    assert.ok(en[key].trim().length > 0, `empty English value for ${key}`);
    assert.ok(tr[key].trim().length > 0, `empty Turkish value for ${key}`);
  }
});

test("interpolation replaces named values and leaves missing ones visible", () => {
  assert.equal(interpolate("Hello {name}, you have {count}", { name: "Ada", count: 3 }), "Hello Ada, you have 3");
  assert.equal(interpolate("Hello {name}", {}), "Hello {name}");
  assert.equal(translate("en", "lock.lockAmountWithPactly", { amount: "2.00 USDC" }), "Lock 2.00 USDC with Pactly");
  assert.equal(translate("tr", "lock.lockAmountWithPactly", { amount: "2.00 USDC" }), "2.00 USDC tutarını Pactly ile kilitle");
});

test("plural forms follow each language's plural rules", () => {
  assert.equal(translatePlural("en", "common.minuteCount", 1), "1 minute");
  assert.equal(translatePlural("en", "common.minuteCount", 2), "2 minutes");
  assert.equal(translatePlural("tr", "common.minuteCount", 1), "1 dakika");
  assert.equal(translatePlural("tr", "common.minuteCount", 5), "5 dakika");
  const enRules = new Intl.PluralRules("en");
  assert.equal(enRules.select(1), "one");
  assert.equal(enRules.select(2), "other");
});

test("detectLocale uses stored preference, then browser languages, then English", () => {
  assert.equal(detectLocale("tr", ["en-US"]), "tr");
  assert.equal(detectLocale(null, ["en-US", "tr-TR"]), "tr");
  assert.equal(detectLocale("bad-value", ["fr-FR"]), "en");
  assert.equal(detectLocale(undefined, []), "en");
});

test("formatters use Intl and honour the shop timezone", () => {
  const trFormat = createFormatters("tr");
  const enFormat = createFormatters("en");
  assert.notEqual(trFormat.number(1234.5), enFormat.number(1234.5));
  assert.equal(trFormat.number(1234.5, { minimumFractionDigits: 2 }), "1.234,50");
  // 22:30 UTC on 1 Jan is already 01:30 on 2 Jan in Istanbul.
  const epoch = Date.UTC(2026, 0, 1, 22, 30) / 1000;
  const istanbul = trFormat.date(epoch, "Europe/Istanbul");
  const utc = trFormat.date(epoch, "UTC");
  assert.notEqual(istanbul, utc);
  assert.ok(istanbul.includes("2"));
  assert.equal(trFormat.duration(2 * 86400 + 19 * 3600), "2g 19sa");
  assert.equal(enFormat.duration(2 * 86400 + 19 * 3600), "2d 19h");
  assert.ok(enFormat.relative(epoch, Date.UTC(2026, 0, 1, 21, 30)).length > 0);
});

test("API errors render from their code and fall back to server text only for unknown codes", () => {
  const t = createTranslator("tr");
  const known = new ApiError({ code: "SLOT_UNAVAILABLE", message: "Server wording" }, 409);
  assert.equal(describeApiError(known, t), tr["error.SLOT_UNAVAILABLE" as keyof typeof tr] ?? "Server wording");
  const known2 = new ApiError({ code: "DEPOSIT_RELEASED", message: "Server wording" }, 409);
  assert.equal(describeApiError(known2, t), tr["error.DEPOSIT_RELEASED"]);
  const unknown = new ApiError({ code: "TOTALLY_NEW_CODE", message: "Server wording" }, 400);
  assert.equal(describeApiError(unknown, t), "Server wording");
  const unknownOutcome = new ApiError({ code: "OUTCOME_UNKNOWN", message: "x" }, 0, { failureKind: "unknown-outcome" });
  assert.equal(describeApiError(unknownOutcome, t), tr["error.OUTCOME_UNKNOWN"]);
  const aborted = new ApiError({ code: "ABORTED", message: "x" }, 0, { aborted: true });
  assert.equal(describeApiError(aborted, t), "");
});

test("release mailto uses the booking's language", () => {
  const base = {
    escrowState: "released" as const,
    clientEmail: "client@example.com",
    shopName: "Kadıköy Berber",
    slotStartsAt: 1_789_574_400,
    proofUrl: "https://app.example/proof/booking-1",
  };
  const english = buildReleaseMailto({ ...base, locale: "en" });
  const turkish = buildReleaseMailto({ ...base, locale: "tr" });
  assert.ok(english && turkish);
  assert.ok(english.includes(encodeURIComponent("Your appointment with")));
  assert.ok(turkish.includes(encodeURIComponent("randevunuz")));
  assert.notEqual(english, turkish);
});

test("money input parsing accepts both separator conventions in either language", () => {
  assert.equal(normaliseTryInput("1.200,50"), "1200.50");
  assert.equal(normaliseTryInput("1,200.50"), "1200.50");
  assert.equal(normaliseTryInput("1200,5"), "1200.5");
  assert.equal(tryToUsdcSmallestUnit("1.200,50", "40"), tryToUsdcSmallestUnit("1,200.50", "40"));
});
