import React from "react";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import { FilterSheet } from "../../src/components/FilterSheet.js";
import { MyBookingsPage } from "../../src/pages/my-bookings/MyBookingsPage.js";
import { BookingsPage } from "../../src/pages/panel/BookingsPage.js";
import { ApplyPage } from "../../src/pages/apply/ApplyPage.js";
import { ResolutionsPage } from "../../src/pages/admin/ResolutionsPage.js";
import { BookingPage } from "../../src/pages/booking/BookingPage.js";
import { createFakeApi, errorResponse } from "../harness/fakeApi.js";
import { createFakeWallet, TEST_SESSION } from "../harness/fakeWallet.js";
import {
  FUTURE_SLOT,
  makeAdminDisputesResponse,
  makeBookingView,
  makeCategory,
  makeClientBookingListItem,
  makeHold,
  makeProviderBookingListItem,
  makeProviderProfile,
  makeQuote,
  makeRate,
} from "../harness/fixtures.js";
import { cleanupTestClients, renderWithProviders } from "../harness/render.js";
import { auditAccessibility, formatViolations } from "../harness/a11y.js";

const cleanups: Array<() => void> = [];

afterEach(() => {
  cleanup();
  cleanupTestClients();
  while (cleanups.length > 0) cleanups.pop()!();
});

function assertAccessible(container: HTMLElement, label: string): void {
  const violations = auditAccessibility(container);
  assert.deepEqual(violations, [], `${label}:\n${formatViolations(violations)}`);
}

test("booking page passes the accessibility audit", async () => {
  const api = createFakeApi()
    .on("GET", "/providers/p1", () => ({ body: makeProviderProfile() }))
    .on("GET", "/quote", () => ({ body: makeQuote() }))
    .on("GET", "/rate", () => ({ body: makeRate() }))
    .on("POST", "/bookings/hold", () => ({ body: makeHold() }))
    .on("GET", "/bookings/b1", () => ({ body: makeBookingView() }));
  cleanups.push(api.install());
  const wallet = createFakeWallet();
  cleanups.push(wallet.restore);

  const { container } = renderWithProviders(<BookingPage />, {
    route: `/book/p1?slot=${FUTURE_SLOT}`,
    path: "/book/:providerId",
    session: TEST_SESSION,
  });
  await screen.findByText(/Step 1 · Slot held/);
  assertAccessible(container, "booking page");
});

test("my bookings page passes the accessibility audit", async () => {
  const api = createFakeApi()
    .on("GET", "/me/bookings", () => ({ body: { bookings: [makeClientBookingListItem()] } }))
    .on("GET", "/rate", () => ({ body: makeRate() }));
  cleanups.push(api.install());
  const wallet = createFakeWallet();
  cleanups.push(wallet.restore);

  const { container } = renderWithProviders(<MyBookingsPage />, {
    route: "/me/bookings",
    session: TEST_SESSION,
  });
  await screen.findByText("Kadıköy Berber");
  assertAccessible(container, "my bookings page");
});

test("panel bookings page passes the accessibility audit", async () => {
  const api = createFakeApi()
    .on("GET", "/me/provider/bookings", () => ({
      body: { bookings: [makeProviderBookingListItem()], trustline: { hasTrustline: true } },
    }))
    .on("GET", "/me/provider", () => ({ body: makeProviderProfile() }))
    .on("GET", "/me/provider/deposit-week-totals", () => ({
      body: {
        weekStart: 1,
        weekEnd: 2,
        returned: { amount: "0", asset: "USDC" },
        released: { amount: "0", asset: "USDC" },
      },
    }))
    .on("GET", "/rate", () => ({ body: makeRate() }));
  cleanups.push(api.install());
  const wallet = createFakeWallet();
  cleanups.push(wallet.restore);

  const { container } = renderWithProviders(<BookingsPage />, {
    route: "/panel/bookings",
    session: TEST_SESSION,
  });
  await screen.findByText("This week");
  assertAccessible(container, "panel bookings page");
});

test("apply page passes the accessibility audit", async () => {
  const api = createFakeApi()
    .on("GET", "/categories", () => ({ body: { categories: [makeCategory()] } }))
    .on("GET", "/me/provider/application", () => errorResponse("NO_APPLICATION", "No application yet.", 404))
    .on("GET", "/me/provider", () => errorResponse("NOT_A_PROVIDER", "No provider profile.", 404))
    .on("GET", "/rate", () => ({ body: makeRate() }));
  cleanups.push(api.install());
  const wallet = createFakeWallet();
  cleanups.push(wallet.restore);

  const { container } = renderWithProviders(<ApplyPage />, {
    route: "/providers/apply",
    session: TEST_SESSION,
  });
  await screen.findByRole("heading", { name: "Your shop" });
  assertAccessible(container, "apply page");
});

test("admin resolutions page passes the accessibility audit", async () => {
  const api = createFakeApi()
    .on("GET", "/admin/disputes", () => ({ body: makeAdminDisputesResponse() }))
    .on("GET", "/rate", () => ({ body: makeRate() }));
  cleanups.push(api.install());
  const wallet = createFakeWallet();
  cleanups.push(wallet.restore);

  const { container } = renderWithProviders(<ResolutionsPage />, {
    route: "/admin/resolutions",
    session: TEST_SESSION,
  });
  await screen.findByText("Refund the client");
  assertAccessible(container, "admin resolutions page");
});

test("the filter sheet traps focus, is labelled from its heading, and restores focus on close", async () => {
  function Harness() {
    const [open, setOpen] = React.useState(false);
    return (
      <div>
        <button type="button" onClick={() => setOpen(true)}>
          Open filters
        </button>
        <FilterSheet
          open={open}
          onClose={() => setOpen(false)}
          formats={[]}
          onToggleFormat={() => {}}
          minPrice={undefined}
          maxPrice={undefined}
          onPriceRangeChange={() => {}}
          maxDepositBps={undefined}
          onMaxDepositBpsChange={() => {}}
          availability={undefined}
          onAvailabilityChange={() => {}}
        />
      </div>
    );
  }
  renderWithProviders(<Harness />);
  const opener = screen.getByRole("button", { name: "Open filters" });
  opener.focus();
  fireEvent.click(opener);
  const dialog = await screen.findByRole("dialog");
  const labelledBy = dialog.getAttribute("aria-labelledby");
  assert.ok(labelledBy);
  assert.equal(document.getElementById(labelledBy)?.textContent, "Filters");
  assert.equal(dialog.contains(document.activeElement), true, "focus moves inside the dialog");

  // Tab cycles inside the dialog.
  const focusables = dialog.querySelectorAll<HTMLElement>("button:not([disabled])");
  const last = focusables[focusables.length - 1]!;
  last.focus();
  fireEvent.keyDown(document, { key: "Tab" });
  assert.equal(dialog.contains(document.activeElement), true);

  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => assert.equal(screen.queryByRole("dialog"), null));
  assert.equal(document.activeElement, opener, "focus returns to the opener");
});
