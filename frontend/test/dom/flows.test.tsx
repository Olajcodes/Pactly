import React from "react";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import { BookingActions } from "../../src/components/BookingActions.js";
import { BookingPage } from "../../src/pages/booking/BookingPage.js";
import { ResolutionsPage } from "../../src/pages/admin/ResolutionsPage.js";
import { ApiError } from "../../src/api/client.js";
import { createFakeApi, errorResponse } from "../harness/fakeApi.js";
import { createFakeWallet, TEST_SESSION } from "../harness/fakeWallet.js";
import {
  FUTURE_SLOT,
  makeAdminDisputesResponse,
  makeBookingView,
  makeHold,
  makeLocalDeposit,
  makeProviderProfile,
  makeQuote,
  makeRate,
} from "../harness/fixtures.js";
import { cleanupTestClients, renderWithProviders } from "../harness/render.js";

const now = () => Math.floor(Date.now() / 1000);

const cleanups: Array<() => void> = [];

afterEach(() => {
  cleanup();
  cleanupTestClients();
  while (cleanups.length > 0) cleanups.pop()!();
});

function setupBookingApi() {
  const api = createFakeApi()
    .on("GET", "/providers/p1", () => ({ body: makeProviderProfile() }))
    .on("GET", "/quote", () => ({ body: makeQuote() }))
    .on("GET", "/rate", () => ({ body: makeRate() }))
    .on("POST", "/bookings/hold", () => ({ body: makeHold() }))
    .on("GET", "/bookings/b1", () => ({ body: makeBookingView() }))
    .on("POST", "/bookings/b1/anchor/challenge", () => ({ body: { authenticated: true } }))
    .on("POST", "/bookings/b1/deposit/local", () => ({ body: makeLocalDeposit({ status: "received" }) }))
    .on("POST", "/bookings/b1/lock", () => ({
      body: {
        deployed: false,
        contractId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
        unsignedXdr: "xdr-deploy",
        txHash: "deploy-hash",
      },
    }))
    .on("POST", "/bookings/b1/fund", () => ({ body: { unsignedXdr: "xdr-fund" } }))
    .on("POST", "/bookings/b1/submit", () => ({ body: { txHash: "submit-hash" } }));
  const restore = api.install();
  cleanups.push(restore);
  return api;
}

function politeText(): string {
  return document.querySelector('[data-announcer="polite"]')?.textContent ?? "";
}

function assertiveText(): string {
  return document.querySelector('[data-announcer="assertive"]')?.textContent ?? "";
}

test("flow: taking a hold and locking a deposit reaches locked and announces each step", async () => {
  const api = setupBookingApi();
  const wallet = createFakeWallet();
  cleanups.push(wallet.restore);

  renderWithProviders(<BookingPage />, {
    route: `/book/p1?slot=${FUTURE_SLOT}`,
    path: "/book/:providerId",
    session: TEST_SESSION,
  });

  // The hold resumes automatically for a signed-in client.
  await screen.findByText(/Step 1 · Slot held/);
  await waitFor(() => assert.ok(politeText().includes("Slot held")));
  assert.equal(document.activeElement?.textContent?.includes("Step 1 · Slot held"), true);

  fireEvent.click(await screen.findByRole("button", { name: "Get bank details" }));
  const lockButtons = await screen.findAllByRole("button", { name: "Lock 20.00 USDC with Pactly" });
  fireEvent.click(lockButtons[0]!);
  fireEvent.click(await screen.findByRole("button", { name: "Confirm and sign" }));

  await waitFor(() => {
    assert.equal(api.calls("POST", "/bookings/b1/submit").length, 2, "deploy and fund submissions");
    assert.equal(wallet.calls.signXdr.length, 2);
    assert.equal(wallet.calls.assertMoneyAction.length, 1);
  });
  await waitFor(() => assert.ok(politeText().includes("Locked")));
});

test("flow: a cancelled passkey prompt leaves the slot held and reports nothing changed", async () => {
  const api = setupBookingApi();
  const wallet = createFakeWallet({ signXdr: "cancel" });
  cleanups.push(wallet.restore);

  renderWithProviders(<BookingPage />, {
    route: `/book/p1?slot=${FUTURE_SLOT}`,
    path: "/book/:providerId",
    session: TEST_SESSION,
  });

  await screen.findByText(/Step 1 · Slot held/);
  fireEvent.click(await screen.findByRole("button", { name: "Get bank details" }));
  const lockButtons = await screen.findAllByRole("button", { name: "Lock 20.00 USDC with Pactly" });
  fireEvent.click(lockButtons[0]!);
  fireEvent.click(await screen.findByRole("button", { name: "Confirm and sign" }));

  await waitFor(() => assert.ok(screen.getByText(/That didn't go through/)));
  await waitFor(() => assert.ok(politeText().includes("That didn't go through")));
  assert.equal(api.calls("POST", "/bookings/b1/submit").length, 0, "nothing was submitted");
});

test("flow: an expired hold says the hold ended and offers it again", async () => {
  const api = createFakeApi()
    .on("GET", "/providers/p1", () => ({ body: makeProviderProfile() }))
    .on("GET", "/quote", () => ({ body: makeQuote() }))
    .on("GET", "/rate", () => ({ body: makeRate() }))
    .on("POST", "/bookings/hold", () => ({ body: makeHold({ isExpiredHold: true }) }))
    .on("GET", "/bookings/b1", () => ({ body: makeBookingView() }));
  cleanups.push(api.install());
  const wallet = createFakeWallet();
  cleanups.push(wallet.restore);

  renderWithProviders(<BookingPage />, {
    route: `/book/p1?slot=${FUTURE_SLOT}`,
    path: "/book/:providerId",
    session: TEST_SESSION,
  });

  await screen.findByText("Your hold ended. Hold this slot again.");
  await waitFor(() => assert.ok(assertiveText().includes("Your hold ended")));
});

test("flow: opening and withdrawing a dispute moves focus to each heading and announces once", async () => {
  const api = createFakeApi()
    .on("GET", "/rate", () => ({ body: makeRate() }))
    .on("POST", "/bookings/b1/dispute", () => ({
      body: {
        unsignedXdr: "xdr-dispute",
        txHash: "dispute-hash",
        reason: "disagreement",
        suggestedOutcome: "refund-client",
      },
    }))
    .on("POST", "/bookings/b1/submit", () => ({ body: { txHash: "submit-hash" } }))
    .on("POST", "/bookings/b1/dispute/withdraw", () => ({ body: { escrowState: "locked", withdrawnAt: now() } }));
  cleanups.push(api.install());
  const wallet = createFakeWallet();
  cleanups.push(wallet.restore);

  const { unmount } = renderWithProviders(
    <BookingActions
      viewer="client"
      id="b1"
      escrowState="locked"
      lifecycle={{ action: "funded" }}
      deposit={{ amount: "200000000", asset: "USDC" }}
      balance={{ amount: "600000000", asset: "USDC" }}
      balanceState="unpaid"
      slotStartsAt={now() - 3600}
      disputeDeadline={now() - 3600 + 7 * 86400}
      arrivedAt={null}
      cancelDeadline={now() + 86400}
      serverTime={now()}
      session={TEST_SESSION}
    />,
    { session: TEST_SESSION },
  );

  fireEvent.click(screen.getByRole("button", { name: "Open a dispute" }));
  const reasonHeading = await screen.findByRole("heading", { name: "What's this about?" });
  await waitFor(() => assert.equal(document.activeElement, reasonHeading));

  fireEvent.click(screen.getByRole("button", { name: "We disagree about what happened" }));
  const dialog = await screen.findByRole("dialog");
  assert.ok(dialog.getAttribute("aria-labelledby"));
  assert.equal(dialog.getAttribute("aria-modal"), "true");
  fireEvent.click(screen.getByRole("button", { name: "Confirm and open dispute" }));
  const confirmHeading = await screen.findByRole("heading", { name: "Open a dispute" });
  await waitFor(() => assert.equal(document.activeElement, confirmHeading));
  fireEvent.click(screen.getAllByRole("button", { name: "Confirm and open dispute" }).at(-1)!);
  
  await waitFor(() => assert.ok(politeText().includes("This needs resolution now")));
  assert.equal(api.calls("POST", "/bookings/b1/submit").length, 1);
  unmount();

  // Withdrawing the dispute restores locked and announces the outcome.
  renderWithProviders(
    <BookingActions
      viewer="client"
      id="b1"
      escrowState="locked"
      lifecycle={{ action: "disputed" }}
      deposit={{ amount: "200000000", asset: "USDC" }}
      balance={{ amount: "600000000", asset: "USDC" }}
      balanceState="unpaid"
      slotStartsAt={now() - 3600}
      disputeDeadline={now() - 3600 + 7 * 86400}
      arrivedAt={null}
      cancelDeadline={now() + 86400}
      serverTime={now()}
      session={TEST_SESSION}
      disputeOpenedByWallet={TEST_SESSION.walletAddress}
    />,
    { session: TEST_SESSION },
  );
  fireEvent.click(screen.getByRole("button", { name: "Withdraw dispute" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm withdrawal" }));
  await waitFor(() => assert.ok(politeText().includes("Dispute withdrawn")));
  assert.equal(api.calls("POST", "/bookings/b1/dispute/withdraw").length, 1);
});

test("flow: releasing as a provider announces the relayed transaction", async () => {
  const api = createFakeApi()
    .on("GET", "/rate", () => ({ body: makeRate() }))
    .on("POST", "/bookings/b1/release", () => ({ body: { unsignedXdr: "xdr-release", txHash: "release-hash" } }))
    .on("POST", "/bookings/b1/submit", () => ({ body: { txHash: "submit-hash" } }));
  cleanups.push(api.install());
  const wallet = createFakeWallet();
  cleanups.push(wallet.restore);

  renderWithProviders(
    <BookingActions
      viewer="provider"
      id="b1"
      escrowState="locked"
      lifecycle={{ action: "approved" }}
      deposit={{ amount: "200000000", asset: "USDC" }}
      balance={{ amount: "600000000", asset: "USDC" }}
      balanceState="unpaid"
      slotStartsAt={FUTURE_SLOT}
      disputeDeadline={FUTURE_SLOT + 7 * 86400}
      arrivedAt={null}
      cancelDeadline={now() + 86400}
      serverTime={now()}
      session={TEST_SESSION}
    />,
    { session: TEST_SESSION },
  );

  fireEvent.click(screen.getByRole("button", { name: "Release deposit" }));
  const dialog = await screen.findByRole("dialog");
  assert.ok(dialog.getAttribute("aria-labelledby"));
  fireEvent.click(screen.getByRole("button", { name: "Confirm and release" }));

  await waitFor(() => assert.ok(politeText().includes("Released. Waiting for it to confirm.")));
  assert.equal(wallet.calls.assertMoneyAction.length, 1);
  assert.equal(api.calls("POST", "/bookings/b1/release").length, 1);
  assert.equal(api.calls("POST", "/bookings/b1/submit").length, 1);
});

test("flow: an admin resolves a dispute and the outcome is announced", async () => {
  const api = createFakeApi()
    .on("GET", "/admin/disputes", () => ({ body: makeAdminDisputesResponse() }))
    .on("GET", "/rate", () => ({ body: makeRate() }))
    .on("POST", "/admin/bookings/b1/resolve", () => ({
      body: { unsignedXdr: "xdr-resolve", txHash: "resolve-hash", outcome: "refund-client" },
    }))
    .on("POST", "/bookings/b1/submit", () => ({ body: { txHash: "submit-hash" } }));
  cleanups.push(api.install());
  const wallet = createFakeWallet();
  cleanups.push(wallet.restore);

  renderWithProviders(<ResolutionsPage />, { route: "/admin/resolutions", session: TEST_SESSION });

  fireEvent.click(await screen.findByRole("button", { name: "Refund the client" }));
  await waitFor(() => {
    assert.equal(api.calls("POST", "/admin/bookings/b1/resolve").length, 1);
    assert.equal(api.calls("POST", "/bookings/b1/submit").length, 1);
  });
  await waitFor(() => assert.ok(politeText().includes("Resolved")));
  assert.equal(wallet.calls.signXdr.length, 1);
});

test("the API layer still refuses unknown requests rather than crashing", async () => {
  const api = createFakeApi();
  cleanups.push(api.install());
  await assert.rejects(
    import("../../src/api/client.js").then(({ apiGet }) => apiGet("/nope", undefined, { retries: 0 })),
    (error: unknown) => error instanceof ApiError && error.status === 404,
  );
  void errorResponse;
});
