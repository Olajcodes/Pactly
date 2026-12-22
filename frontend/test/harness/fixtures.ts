/**
 * Typed fixture builders built from `src/api/types.ts` (issue #273).
 */
import type {
  AdminDisputeListItem,
  AdminDisputesResponse,
  BookingView,
  CategoryWithProviderCount,
  HoldSlotResponse,
  LocalDepositView,
  MyBookingsResponse,
  ProviderApplication,
  ProviderBookingListItem,
  ProviderProfile,
  QuoteResponse,
  RateResponse,
} from "../../src/api/types";
import type { Session } from "../../src/wallet";

export const TEST_SESSION: Session = {
  token: "test-token",
  walletAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  passkeyContractId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
};

export const FUTURE_SLOT = Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;

export function makeProviderProfile(overrides: Partial<ProviderProfile> = {}): ProviderProfile {
  return {
    id: "p1",
    displayName: "Kadıköy Berber",
    title: "Cut and beard",
    bio: "A calm chair in Kadıköy.",
    languages: ["Turkish", "English"],
    category: { id: "c1", name: "Barber", slug: "barber" },
    location: "Moda, Kadıköy, Istanbul",
    sessionFormat: "in_person",
    sessionLengthMinutes: 45,
    price: { amount: "800000000", asset: "USDC" },
    deposit: { amount: "200000000", asset: "USDC" },
    depositRateBps: 2500,
    cancellationWindowHours: 24,
    maxBookingDaysAhead: null,
    bufferMinutes: 0,
    verifiedSessionCount: 3,
    providerCancellationCount: 0,
    isApproved: true,
    bookingsPaused: false,
    timezone: "Europe/Istanbul",
    slots: [FUTURE_SLOT],
    reviews: [],
    ...overrides,
  };
}

export function makeCategory(overrides: Partial<CategoryWithProviderCount> = {}): CategoryWithProviderCount {
  return { id: "c1", name: "Barber", slug: "barber", providerCount: 1, ...overrides };
}

export function makeQuote(amount = "200000000"): QuoteResponse {
  const now = Math.floor(Date.now() / 1000);
  return {
    amount,
    asset: "USDC",
    fiat: { amount: "80.00", currency: "TRY", decimals: 2 },
    quotedAt: now,
    maxAgeSeconds: 60,
    expiresAt: now + 60,
    spreadApplied: true,
  };
}

export function makeRate(rate = "40"): RateResponse {
  return { rate, currency: "TRY", decimals: 2, quotedAt: Math.floor(Date.now() / 1000) };
}

export function makeHold(overrides: Partial<HoldSlotResponse> = {}): HoldSlotResponse {
  const now = Math.floor(Date.now() / 1000);
  return {
    bookingId: "b1",
    intakeAnswers: [],
    holdExpiresAt: now + 600,
    deposit: { amount: "200000000", asset: "USDC" },
    balance: { amount: "600000000", asset: "USDC" },
    price: { amount: "800000000", asset: "USDC" },
    cancelDeadline: now + 24 * 3600,
    serverTime: now,
    provider: { id: "p1", displayName: "Kadıköy Berber", title: "Cut and beard" },
    ...overrides,
  };
}

export function makeLocalDeposit(overrides: Partial<LocalDepositView> = {}): LocalDepositView {
  const now = Math.floor(Date.now() / 1000);
  return {
    status: "received",
    statusLabel: "Received",
    bankDetails: { iban: "TR00 0000 0000 0000 0000 0000 00", reference: "PACTLY-1" },
    holdExpiresAt: now + 600,
    sandbox: true,
    ...overrides,
  };
}

export function makeBookingView(overrides: Partial<BookingView> = {}): BookingView {
  const now = Math.floor(Date.now() / 1000);
  return {
    id: "b1",
    escrowState: "locked",
    lifecycle: { contractId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", action: "funded" },
    pendingAction: null,
    holdExpiresAt: now + 600,
    holdReleasedReason: null,
    contractId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    deploySubmitted: true,
    contractHistory: [{ contractId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", active: true }],
    deposit: { amount: "200000000", asset: "USDC" },
    balance: { amount: "600000000", asset: "USDC" },
    price: { amount: "800000000", asset: "USDC" },
    slotStartsAt: FUTURE_SLOT,
    disputeDeadline: FUTURE_SLOT + 7 * 24 * 3600,
    cancelDeadline: now + 24 * 3600,
    serverTime: now,
    lastReconciledAt: now,
    provider: { id: "p1", displayName: "Kadıköy Berber", title: "Cut and beard" },
    balancePaymentTxHash: null,
    intakeAnswers: [],
    anchorTransactionId: null,
    note: null,
    lateNote: null,
    receivingAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    ...overrides,
  };
}

export function makeClientBookingListItem(overrides: Partial<MyBookingsResponse["bookings"][number]> = {}) {
  const now = Math.floor(Date.now() / 1000);
  return {
    id: "b1",
    slotStartsAt: FUTURE_SLOT,
    disputeDeadline: FUTURE_SLOT + 7 * 24 * 3600,
    deposit: { amount: "200000000", asset: "USDC" },
    balance: { amount: "600000000", asset: "USDC" },
    price: { amount: "800000000", asset: "USDC" },
    escrowState: "locked" as const,
    lifecycle: { action: "funded" as const },
    pendingAction: null,
    balanceState: "unpaid" as const,
    balancePaymentTxHash: null,
    anchorTransactionId: null,
    cancelDeadline: now + 24 * 3600,
    serverTime: now,
    contractId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    holdExpiresAt: null,
    declinedAt: null,
    isExpiredHold: false,
    arrivedAt: null,
    receivingAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    provider: { id: "p1", displayName: "Kadıköy Berber", title: "Cut and beard" },
    ...overrides,
  };
}

export function makeProviderBookingListItem(
  overrides: Partial<ProviderBookingListItem> = {},
): ProviderBookingListItem {
  return {
    ...makeClientBookingListItem(),
    clientWalletAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    clientEmail: "client@example.com",
    intakeAnswers: [],
    inPersonBalance: null,
    ...overrides,
  } as ProviderBookingListItem;
}

export function makeAdminDispute(overrides: Partial<AdminDisputeListItem> = {}): AdminDisputeListItem {
  const now = Math.floor(Date.now() / 1000);
  return {
    bookingId: "b1",
    contractId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    openedByWallet: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    openedByRole: "client",
    reason: "disagreement",
    suggestedOutcome: "refund-client",
    amount: { amount: "200000000", asset: "USDC" },
    provider: { id: "p1", displayName: "Kadıköy Berber", title: "Cut and beard" },
    clientWalletAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    slotStartsAt: FUTURE_SLOT,
    openedAt: now - 60,
    note: "They did not show up.",
    evidenceHash: "a".repeat(64),
    pendingAction: null,
    intakeAnswers: [],
    ...overrides,
  };
}

export function makeAdminDisputesResponse(disputes: AdminDisputeListItem[] = [makeAdminDispute()]): AdminDisputesResponse {
  return { disputes };
}

export function makeApplication(overrides: Partial<ProviderApplication> = {}): ProviderApplication {
  return {
    id: "app1",
    state: "pending",
    name: "Kadıköy Berber",
    title: "Cut and beard",
    category: { id: "c1", name: "Barber", slug: "barber" },
    serviceDescription: "A calm chair.",
    sessionFormat: "in_person",
    sessionLengthMinutes: 45,
    price: { amount: "800000000", asset: "USDC" },
    deposit: { amount: "200000000", asset: "USDC" },
    depositRateBps: 2500,
    cancellationWindowHours: 24,
    rejectionReason: null,
    createdAt: Date.now(),
    decisionAt: null,
    profileId: null,
    ...overrides,
  };
}
