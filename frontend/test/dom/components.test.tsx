import React from "react";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";

import { BookingCard } from "../../src/components/BookingCard.js";
import { Countdown } from "../../src/components/Countdown.js";
import { DepositPill } from "../../src/components/DepositPill.js";
import { SlotChip } from "../../src/components/SlotChip.js";
import { LockButton } from "../../src/components/LockButton.js";
import { StateLabel, bookingStateLabel } from "../../src/components/StateLabel.js";
import { auditAccessibility, formatViolations } from "../harness/a11y.js";
import { cleanupTestClients, renderWithProviders } from "../harness/render.js";
import { advanceTimers, disableFakeTimers, enableFakeTimers } from "../harness/timers.js";

const SESSION = { token: "t", walletAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" };

afterEach(() => {
  cleanup();
  cleanupTestClients();
  disableFakeTimers();
});

function renderLockButton(props: Partial<Parameters<typeof LockButton>[0]> = {}) {
  return renderWithProviders(
    <LockButton depositAmount="20000000" onClick={() => {}} {...props} />,
  );
}

test("LockButton shows the server deposit amount and disables itself without one", () => {
  renderLockButton();
  assert.ok(screen.getByRole("button", { name: "Lock 2.00 USDC with Pactly" }));
  cleanup();

  renderLockButton({ depositAmount: undefined });
  const disabled = screen.getByRole("button", { name: "Lock with Pactly" }) as HTMLButtonElement;
  assert.equal(disabled.disabled, true);
});

test("LockButton shows blocked reasons and the waiting state", () => {
  renderLockButton({ blockedReason: "Answer the required questions first." });
  const button = screen.getByRole("button", { name: "Lock 2.00 USDC with Pactly" }) as HTMLButtonElement;
  assert.equal(button.disabled, true);
  assert.ok(screen.getByText("Answer the required questions first."));
  cleanup();

  renderLockButton({ waitingOn: "Create your escrow" });
  assert.equal(screen.getByRole("button", { name: "Lock 2.00 USDC with Pactly" }).textContent, "Locking…");
  assert.ok(screen.getByText("Create your escrow"));
});

test("LockButton offers Try again after 60 seconds with controlled timers", () => {
  enableFakeTimers(Date.now());
  let retried = false;
  renderWithProviders(
    <LockButton
      depositAmount="20000000"
      waitingOn="Create your escrow"
      onClick={() => {}}
      onOpenWalletAgain={() => {
        retried = true;
      }}
    />,
  );
  assert.equal(screen.queryByRole("button", { name: "Try again" }), null);
  act(() => advanceTimers(60_000));
  const retry = screen.getByRole("button", { name: "Try again" });
  fireEvent.click(retry);
  assert.equal(retried, true);
});

test("StateLabel covers every lifecycle in English and Turkish", () => {
  assert.equal(bookingStateLabel({ lifecycle: { action: "funded" }, viewer: "client" }), "Funded");
  assert.equal(bookingStateLabel({ lifecycle: { action: "completed" }, viewer: "client" }), "Appointment completed");
  assert.equal(bookingStateLabel({ lifecycle: { action: "approved" }, viewer: "client" }), "Ready to release");
  assert.equal(bookingStateLabel({ lifecycle: { action: "disputed" }, viewer: "client" }), "In resolution");
  assert.equal(bookingStateLabel({ lifecycle: { action: "released" }, viewer: "client" }), "Released");
  assert.equal(
    bookingStateLabel({ lifecycle: { action: "resolved", outcome: "refund-client" }, viewer: "client" }),
    "Resolved · Refunded to you",
  );
  assert.equal(
    bookingStateLabel({ lifecycle: { action: "resolved", outcome: "pay-provider" }, viewer: "provider" }),
    "Resolved · Paid to you",
  );
  assert.equal(bookingStateLabel({ lifecycle: {}, viewer: "client" }), "Waiting for your lock");
  assert.equal(bookingStateLabel({ lifecycle: {}, viewer: "client", declined: true }), "Declined by the shop");
  assert.equal(
    bookingStateLabel({ lifecycle: { action: "funded" }, viewer: "client", locale: "tr" }),
    "Depozito kilitlendi",
  );
});

test("BookingCard shows the state label as text, not colour alone", () => {
  const { container } = renderWithProviders(
    <BookingCard
      viewer="client"
      heading="Kadıköy Berber"
      id="b1"
      slotStartsAt={Math.floor(Date.now() / 1000) + 86400}
      disputeDeadline={Math.floor(Date.now() / 1000) + 86400 + 7 * 86400}
      serverTime={Math.floor(Date.now() / 1000)}
      deposit={{ amount: "200000000", asset: "USDC" }}
      balance={{ amount: "600000000", asset: "USDC" }}
      escrowState="locked"
      lifecycle={{ action: "disputed" }}
      balanceState="unpaid"
      cancelDeadline={Math.floor(Date.now() / 1000) + 86400}
      contractId={null}
      balancePaymentTxHash={null}
      session={SESSION}
    />,
  );
  const label = screen.getByText("In resolution");
  assert.equal(label.className.includes("state-label--alert"), true);
  assert.equal(label.textContent, "In resolution");
  const violations = auditAccessibility(container);
  assert.deepEqual(violations, [], formatViolations(violations));
});

test("Countdown announces the alert threshold and the end, not every tick", () => {
  const serverTime = 1_800_000_000;
  enableFakeTimers(serverTime * 1000);
  renderWithProviders(
    <Countdown cancelDeadline={serverTime + 6 * 3600 + 30} serverTime={serverTime} depositLocked />,
  );
  const polite = () => document.querySelector('[data-announcer="polite"]')?.textContent ?? "";
  assert.equal(polite(), "", "nothing announced on first paint");
  // One tick drops below six hours -> announced once.
  act(() => advanceTimers(60_000));
  assert.equal(polite(), "6 hours left to cancel for free");
  // More ticks in the same bucket do not announce again.
  act(() => advanceTimers(60_000));
  assert.equal(polite(), "6 hours left to cancel for free");
});

test("Countdown says when the free-cancellation window has ended", () => {
  const serverTime = 1_800_000_000;
  enableFakeTimers(serverTime * 1000);
  renderWithProviders(
    <Countdown cancelDeadline={serverTime + 300} serverTime={serverTime} depositLocked />,
  );
  for (let i = 0; i < 6; i += 1) {
    act(() => advanceTimers(60_000));
  }
  assert.ok(screen.getByText(/Window closed/));
  assert.equal(
    document.querySelector('[data-announcer="polite"]')?.textContent,
    "The free-cancellation window has ended.",
  );
});

test("the document lang follows the active language and the UI renders Turkish", () => {
  renderWithProviders(
    <StateLabel lifecycle={{ action: "funded" }} viewer="client" />,
    { locale: "tr" },
  );
  assert.equal(document.documentElement.lang, "tr");
  assert.ok(screen.getByText("Depozito kilitlendi"));
  cleanup();
  document.documentElement.lang = "en";
});

test("DepositPill and SlotChip carry their state as text, not colour alone", () => {
  renderWithProviders(
    <DepositPill amount="200000000" cancellationWindowHours={24} depositRateBps={2500} />,
  );
  const pill = screen.getByText(/deposit/);
  assert.ok(pill.textContent?.includes("25% of price"));
  assert.ok(pill.textContent?.includes("full refund up to 24h before"));
  cleanup();

  renderWithProviders(
    <SlotChip
      startsAt={1_800_000_000}
      timeZone="Europe/Istanbul"
      reason="Already held by another client"
    />,
  );
  const chip = screen.getByRole("button");
  assert.equal(chip.getAttribute("aria-disabled"), "true");
  assert.ok(chip.textContent?.includes("Already held by another client"));
});
