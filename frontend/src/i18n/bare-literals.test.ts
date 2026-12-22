import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

/**
 * Issue #274: fails when a migrated component renders a bare English string
 * literal instead of reading it from the message catalogue.
 */
const CHECKED_COMPONENTS = [
  "App.tsx",
  "components/StateLabel.tsx",
  "components/DepositPill.tsx",
  "components/SlotChip.tsx",
  "components/Countdown.tsx",
  "components/LockButton.tsx",
  "components/WalletAddressConfirm.tsx",
  "components/FilterSheet.tsx",
  "components/BookingCard.tsx",
  "components/BookingActions.tsx",
  "components/EscrowProof.tsx",
  "components/TryAmount.tsx",
];

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/[^\n]*/g, "$1");
}

function findBareLiterals(file: string, source: string): string[] {
  const cleaned = stripComments(source);
  const findings: string[] = [];
  const patterns: RegExp[] = [
    />[^<>{}]*[A-Za-zÇĞİÖŞÜçğıöşü][^<>{}]*</g,
    /(?:aria-label|placeholder|title|alt|confirmLabel|cancelLabel)="[^"]*[A-Za-z][^"]*"/g,
  ];
  for (const pattern of patterns) {
    for (const match of cleaned.matchAll(pattern)) {
      const text = match[0];
      if (/useState|useRef|useEffect|Promise|=>|;|\bconst\b|\blet\b|\bfunction\b/.test(text)) continue;
      // Brand names and technical tokens are allowed.
      const words = text.replace(/[^\p{L}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
      const meaningful = words.filter((word) => !["Pactly", "USDC", "TRY", "Trustless", "Work", "SHA"].includes(word));
      if (meaningful.length === 0) continue;
      const index = match.index ?? 0;
      const line = cleaned.slice(0, index).split("\n").length;
      findings.push(`${file}:${line}: ${text.replace(/\s+/g, " ").trim().slice(0, 100)}`);
    }
  }
  return findings;
}

test("migrated components contain no bare string literals in rendered output", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const findings: string[] = [];
  for (const relative of CHECKED_COMPONENTS) {
    const path = `${root}${relative}`;
    const source = readFileSync(path, "utf8");
    findings.push(...findBareLiterals(relative, source));
  }
  assert.deepEqual(findings, [], `bare rendered strings found:\n${findings.join("\n")}`);
});
