import { useEffect, useRef, useState } from "react";

import { ApiError } from "../api/client";
import {
  approveAppointment,
  buildBalancePayment,
  completeAppointment,
  markBalancePaidCash,
  markBookingArrived,
  openDispute,
  releaseDeposit,
  submitBalancePayment,
  submitSignedTransaction,
  withdrawDispute,
} from "../api/hooks";
import { isDisputeWindowOpen } from "../lib/serverDispute";
import { isFreeCancelOpen } from "../lib/serverCancel";
import { assertMoneyAction, getSession, signXdr, type Session } from "../wallet";
import { LOCAL_CURRENCY_UNAVAILABLE_NOTE } from "../lib/money";
import { signingAddressMismatch } from "../lib/walletConfirmation";
import { runTxPipeline } from "../lib/txPipeline";
import { WalletAddressConfirm } from "./WalletAddressConfirm";
import { ReceivingAddress } from "./ReceivingAddress";
import { useFormatTry } from "./TryAmount";
import { describeApiError } from "../i18n/apiErrors";
import { type MessageKey } from "../i18n/catalogue";
import { useI18n } from "../i18n/I18nProvider";
import { useAnnouncer } from "./Announcer";
import type {
  ActionResponse,
  BalanceState,
  BookingLifecycle,
  DisputeReason,
  Money,
  PendingActionKind,
  ReleaseDepositResponse,
} from "../api/types";

export interface BookingActionsProps {
  viewer: "client" | "provider";
  id: string;
  escrowState: "locked" | "released" | "refunded" | null;
  lifecycle: BookingLifecycle;
  /** Story 3.6 (review round): while set, every action hides itself in
   * favor of a plain "waiting" notice -- a signed transaction for this
   * action kind has already been relayed and is awaiting chain
   * confirmation, so building another one here would only ever create a
   * second, redundant transaction (the backend refuses it outright,
   * `409 ACTION_PENDING`, but the UI should never let it get that far). */
  pendingAction?: PendingActionKind;
  deposit: Money;
  /** Story 3.7: the balance's own amount and state -- drives "Pay balance"
   * (client) and "Mark paid in person" (provider). The balance row's own
   * "View payment record" link lives in `BookingCard.tsx`/`BookingsPage
   * .tsx` instead of here (review follow-up: this component renders nothing
   * once the booking leaves `locked`, which is exactly when a settled
   * booking's own link would need to keep showing). */
  balance: Money;
  balanceState: BalanceState;
  /** UTC epoch seconds -- `null` for a pre-3.4 booking with no slot. Gates
   * appointment-timed actions, including "Pay balance" and the dispute
   * window. */
  slotStartsAt: number | null;
  /** UTC epoch seconds calculated by the server; `null` when the slot time is unknown. */
  disputeDeadline: number | null;
  /** UTC epoch seconds -- when the provider marked the client as arrived,
   * `null` until marked. */
  arrivedAt: number | null;
  /** UTC epoch seconds -- absent/null means no free-cancellation deadline
   * (no countdown; cancel stays available). */
  cancelDeadline?: number | null;
  /** UTC epoch seconds from the booking payload. Drives cancellation and
   * dispute-window display timing; never trust the browser clock alone.
   * Resynced on each refetch. */
  serverTime?: number;
  session?: Session;
  /** Issue #44: the wallet address that opened the dispute (when one is
   * open and unresolved). Used to show "Withdraw dispute" to the opener
   * only. */
  disputeOpenedByWallet?: string | null;
  /** Issue #158: the address stored for this booking's shop, shown (and
   * copyable) on the booking for the client and the shop alike. Never a
   * newly generated address -- the same one the escrow already pays. */
  receivingAddress?: string | null;
  /** Called once an action's signed transaction has actually been relayed
   * (escrow actions), or once a balance action's own final outcome is
   * known -- the caller's own cue to refetch its list/view. May return the
   * refetch's own promise (review follow-up: "Pay balance" awaits it after
   * an ambiguous `PAYMENT_UNAVAILABLE` outcome, so it never re-enables
   * itself on stale data); a caller that returns nothing still works
   * exactly as before. */
  onActionSubmitted?: () => unknown;
  onUnauthorized?: () => void;
}

/** Story 3.6 (review round): each dispute reason is bound to whichever role
 * may actually claim it -- a client may claim that the client is
 * cancelling, that the provider did not show up, or a plain disagreement; a
 * provider's own three mirror that (the backend refuses any other
 * combination, `400 INVALID_REASON`). */
const DISPUTE_REASON_OPTIONS: Record<"client" | "provider", Array<{ value: DisputeReason; labelKey: MessageKey }>> = {
  client: [
    { value: "client-cancel", labelKey: "actions.reasonClientCancel" },
    { value: "provider-no-show", labelKey: "actions.reasonProviderNoShow" },
    { value: "disagreement", labelKey: "actions.reasonDisagreement" },
  ],
  provider: [
    { value: "provider-cancel", labelKey: "actions.reasonClientCancel" },
    { value: "client-no-show", labelKey: "actions.reasonClientNoShow" },
    { value: "disagreement", labelKey: "actions.reasonDisagreement" },
  ],
};

/** EXPERIENCE.md's own "Cancelling and resolution" copy: the policy's own
 * words, stated before any signature is ever asked for, kept strictly
 * separate from what the chain has actually done. Never names "the clinic"
 * (implementation vocabulary never reaches users past its own domain, and
 * this product is vertical-agnostic besides) -- always "the provider", and
 * phrased from *this* viewer's own side ("to you" rather than "to the
 * client" when the viewer is the client, and symmetrically for the
 * provider). */
function policyStatement(
  suggestedOutcome: "refund-client" | "pay-provider" | undefined,
  depositLabel: string,
  viewer: "client" | "provider",
  t: (key: MessageKey, params?: Record<string, string | number>) => string,
): string {
  if (suggestedOutcome === "refund-client") {
    return t(viewer === "client" ? "actions.policyRefundYou" : "actions.policyRefundClient", { deposit: depositLabel });
  }
  if (suggestedOutcome === "pay-provider") {
    return t(viewer === "provider" ? "actions.policyPayProviderYou" : "actions.policyPayProvider", { deposit: depositLabel });
  }
  return t("actions.policyNoOutcome");
}

type ActionKind = "complete" | "approve" | "release" | "withdraw-dispute";

type DisputeStep =
  | { kind: "idle" }
  | { kind: "picking-reason" }
  | { kind: "confirming"; reason: DisputeReason; suggestedOutcome: "refund-client" | "pay-provider" | undefined; unsignedXdr: string };

/** Story 3.7's own balance actions -- kept distinct from `ActionKind` above
 * (escrow actions) since they hit an entirely separate pair of routes
 * (`/balance/pay`+`/balance/submit`, `/balance/mark-cash`), never the
 * escrow submit endpoint. `"confirming-balance"` is its own state (review
 * follow-up) rather than reusing `"pay-balance"` for the whole call: unlike
 * the escrow actions' own submit (a quick relay the reconciler confirms
 * later), `submitBalancePayment` itself polls to a final on-chain result,
 * which can take up to the built transaction's own 5-minute timeout --
 * "Confirm with your passkey…" would sit there, wrong, for all of it. */
type BalanceActionKind = "pay-balance" | "confirming-balance" | "mark-cash" | "mark-arrived";

type WalletConfirm =
  | { kind: "complete"; address: string }
  | { kind: "approve"; address: string }
  | { kind: "release"; address: string }
  | { kind: "dispute"; address: string; reason: DisputeReason }
  | { kind: "pay-balance"; address: string };

/**
 * The role-correct action buttons for one booking (Story 3.6): "Mark
 * appointment complete" (provider, from `funded` only), "Approve" (client,
 * from `funded` or `completed`), "Release deposit" (provider, from
 * `approved`), and "Open a dispute" (either side, from any pre-dispute
 * state during the seven days starting at the appointment) -- each reuses
 * 3.4's own `signXdr` + `submitSignedTransaction`
 * pair. Shared by `BookingCard.tsx` (My bookings, and the panel's card view
 * below 1024px) and `BookingsPage.tsx`'s desktop table, so the
 * sign-and-submit flow for every action lives in exactly one place. No
 * action is ever shown once the lifecycle has reached `disputed`,
 * `released` or `resolved`, or while `pendingAction` is set. Story 3.7
 * adds "Pay balance" (client) and "Mark paid in person" (provider),
 * entirely separate routes from the escrow actions above (AD-3).
 */
export function BookingActions({
  viewer,
  id,
  escrowState,
  lifecycle,
  pendingAction,
  deposit,
  balance,
  balanceState,
  slotStartsAt,
  disputeDeadline,
  arrivedAt,
  cancelDeadline,
  serverTime,
  session,
  disputeOpenedByWallet,
  receivingAddress,
  onActionSubmitted,
  onUnauthorized,
}: BookingActionsProps) {
  const { t } = useI18n();
  const { announce } = useAnnouncer();
  const [busyAction, setBusyAction] = useState<ActionKind | "dispute" | BalanceActionKind | undefined>(undefined);
  const [notice, setNotice] = useState<{ text: string; alert?: boolean } | undefined>(undefined);
  const [disputeStep, setDisputeStep] = useState<DisputeStep>({ kind: "idle" });
  const [confirmingCash, setConfirmingCash] = useState(false);
  const [walletConfirm, setWalletConfirm] = useState<WalletConfirm | undefined>();
  const [syncedAtMs, setSyncedAtMs] = useState(() => Date.now());
  const [, setTick] = useState(0);
  const errorNoticeRef = useRef<HTMLParagraphElement | null>(null);
  const actionsRef = useRef<HTMLDivElement | null>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const previousStepKind = useRef(disputeStep.kind);
  const disputeStepKindRef = useRef(disputeStep.kind);
  disputeStepKindRef.current = disputeStep.kind;
  const previousBusy = useRef(busyAction);

  useEffect(() => {
    if (!notice?.text) return;
    announce(notice.text, notice.alert ? "assertive" : "polite");
    if (notice.alert) {
      errorNoticeRef.current?.focus();
    }
  }, [notice, announce]);

  useEffect(() => {
    if (disputeStep.kind === previousStepKind.current) return;
    previousStepKind.current = disputeStep.kind;
    if (disputeStep.kind === "picking-reason" || disputeStep.kind === "confirming") {
      stepHeadingRef.current?.focus();
    } else if (disputeStep.kind === "idle") {
      actionsRef.current?.focus();
    }
  }, [disputeStep.kind]);

  useEffect(() => {
    const wasBusy = previousBusy.current !== undefined;
    previousBusy.current = busyAction;
    if (wasBusy && busyAction === undefined && disputeStepKindRef.current === "idle") {
      actionsRef.current?.focus();
    }
  }, [busyAction]);

  useEffect(() => {
    setSyncedAtMs(Date.now());
  }, [serverTime, cancelDeadline, slotStartsAt]);

  useEffect(() => {
    if (serverTime == null) return;
    const interval = setInterval(() => setTick((n) => n + 1), 1_000);
    return () => clearInterval(interval);
  }, [serverTime]);
  /** Review follow-up (item 8): an ambiguous `PAYMENT_UNAVAILABLE` after the
   * client already signed means Pactly itself does not yet know whether the
   * payment landed -- "Pay balance" stays hidden/disabled until a refetch
   * of this booking confirms it is still `unpaid`, so the client can never
   * fire a second real payment while the first one's outcome is unknown. */
  const [verifyingBalance, setVerifyingBalance] = useState(false);
  /** Issue #22: the note and evidence hash the disputing party attaches to
   * the dispute before confirming it. */
  const [disputeNote, setDisputeNote] = useState("");
  const [disputeEvidenceHash, setDisputeEvidenceHash] = useState("");
  const [withdrawConfirm, setWithdrawConfirm] = useState(false);
  const formatTryAmount = useFormatTry();

  function describeFailure(error: unknown): string {
    return describeApiError(error, t);
  }

  function walletAddressIsCurrent(shownAddress: string): boolean {
    return !signingAddressMismatch(shownAddress, session?.walletAddress)
      && !signingAddressMismatch(shownAddress, session?.walletAddress);
  }

  async function confirmWalletAction(): Promise<void> {
    if (!walletConfirm || !session) return;
    if (!walletAddressIsCurrent(walletConfirm.address)) {
      setNotice({ text: t("actions.signingWalletChanged"), alert: true });
      setWalletConfirm(undefined);
      return;
    }
    switch (walletConfirm.kind) {
      case "complete":
        await runAction("complete", () => completeAppointment(id, session), t("actions.markedComplete"));
        break;
      case "approve":
        await runAction("approve", () => approveAppointment(id, session), t("actions.approved"));
        break;
      case "release":
        await runAction(
          "release",
          (assertionToken) => releaseDeposit(id, session, assertionToken!),
          t("actions.released"),
          true,
        );
        break;
      case "dispute":
        await pickDisputeReason(walletConfirm.reason);
        break;
      case "pay-balance":
        await handlePayBalance();
        break;
    }
    setWalletConfirm(undefined);
  }

  async function runAction(
    kind: ActionKind,
    build: (assertionToken?: string) => Promise<ActionResponse>,
    successNotice: string,
    freshPasskey = false,
  ): Promise<void> {
    if (!session || busyAction) return;
    setBusyAction(kind);
    setNotice(undefined);
    try {
      let assertionToken: string | undefined;
      if (freshPasskey) {
        try {
          assertionToken = await assertMoneyAction(session);
        } catch {
          setNotice({ text: t("actions.notSigned") });
          return;
        }
      }
      const built = await build(assertionToken);
      let signedXdr: string;
      try {
        signedXdr = await signXdr(built.unsignedXdr, session.walletAddress, assertionToken);
      } catch {
        setNotice({ text: t("actions.notSigned") });
        return;
      }
      await submitSignedTransaction(id, signedXdr, session);
      setNotice({ text: successNotice });
      onActionSubmitted?.();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
      const result = await runTxPipeline({
        action: kind,
        assertionScope: freshPasskey ? () => assertMoneyAction(session) : undefined,
        build: async (assertionToken) => {
          const built = await build(assertionToken);
          return { unsignedXdr: built.unsignedXdr };
        },
        sign: (unsignedXdr, assertionToken) => signXdr(unsignedXdr, session.walletAddress, assertionToken),
        submit: (signedXdr) => submitSignedTransaction(id, signedXdr, session),
      });
      if (result.status === "done") {
        setNotice({ text: successNotice });
        onActionSubmitted?.();
      } else if (result.failure.failureClass === "session-expired") {
        onUnauthorized?.();
      } else {
        setNotice({ text: result.failure.message, alert: true });
      }
    } finally {
      setBusyAction(undefined);
    }
  }

  async function confirmDispute(): Promise<void> {
    if (disputeStep.kind !== "confirming" || !session) return;
    if (signingAddressMismatch(session.walletAddress, getSession()?.walletAddress)) {
      setNotice({ text: t("actions.signingWalletChanged"), alert: true });
      setDisputeStep({ kind: "idle" });
      return;
    }
    setBusyAction("dispute");
    setNotice(undefined);
    try {
      let signedXdr: string;
      try {
        signedXdr = await signXdr(disputeStep.unsignedXdr, session.walletAddress);
      } catch {
        setNotice({ text: t("actions.notSigned") });
        return;
      }
      await submitSignedTransaction(id, signedXdr, session);
      setDisputeStep({ kind: "idle" });
      setNotice({ text: t("actions.disputeOpened") });
      onActionSubmitted?.();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
    setBusyAction("dispute");
    setNotice(undefined);
    try {
      const result = await runTxPipeline({
        action: "open dispute",
        build: async () => ({ unsignedXdr: disputeStep.unsignedXdr }),
        sign: (unsignedXdr) => signXdr(unsignedXdr, session.walletAddress),
        submit: (signedXdr) => submitSignedTransaction(id, signedXdr, session),
      });
      if (result.status === "done") {
        setDisputeStep({ kind: "idle" });
        setNotice({ text: 'This needs resolution now. It reads "In resolution" until Pactly resolves it.' });
        onActionSubmitted?.();
      } else if (result.failure.failureClass === "session-expired") {
        onUnauthorized?.();
      } else {
        setNotice({ text: result.failure.message, alert: true });
      }
    } finally {
      setBusyAction(undefined);
    }
  }

  async function pickDisputeReason(reason: DisputeReason): Promise<void> {
    if (!session) return;
    setBusyAction("dispute");
    setNotice(undefined);
    try {
      let assertionToken: string;
      try {
        assertionToken = await assertMoneyAction(session);
      } catch {
        setNotice({ text: t("actions.notSigned") });
        return;
      }
      const result = await openDispute(id, reason, session, assertionToken);
      setWalletConfirm(undefined);
      setDisputeStep({ kind: "confirming", reason, suggestedOutcome: result.suggestedOutcome, unsignedXdr: result.unsignedXdr });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        onUnauthorized?.();
        return;
      }
      setNotice({ text: describeFailure(error), alert: true });
    } finally {
      setBusyAction(undefined);
    }
  }

  /**
   * "Pay balance" (client only): builds the unsigned payment, signs it, and
   * relays it through `/balance/submit` -- distinct from `runAction` above
   * since it hits a wholly separate pair of routes (AD-3: the balance
   * payment never touches the escrow submit endpoint), even though the
   * sign-then-submit shape is otherwise identical. The success notice reads
   * "Paid through Pactly" only once the ledger has actually confirmed
   * (`submitBalancePayment` itself polls to a final result before
   * resolving), never merely on submission. Split into two `try` blocks
   * (review follow-up) so only a failure *after* the signature returns --
   * build, and a declined signature, can never leave money in an unknown
   * state -- gets the ambiguous-outcome treatment below.
   */
  async function handlePayBalance(): Promise<void> {
    if (!session || busyAction) return;
    setBusyAction("pay-balance");
    setNotice(undefined);
    try {
      ({ unsignedXdr } = await buildBalancePayment(id, session));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        onUnauthorized?.();
      } else {
        setNotice({ text: describeFailure(error), alert: true });
      }
      setBusyAction(undefined);
      return;
    }

    let signedXdr: string;
    try {
      signedXdr = await signXdr(unsignedXdr, session.walletAddress);
    } catch {
      setNotice({ text: "You didn't sign. Nothing changed -- try again whenever you're ready." });
      setBusyAction(undefined);
      return;
    }

    // The signature is spent from here on -- "Confirm with your passkey…"
    // no longer applies; the wait is now for the ledger, not the wallet.
    setBusyAction("confirming-balance");
    try {
      await submitBalancePayment(id, signedXdr, session);
      setNotice({ text: t("actions.paidThroughPactly") });
      onActionSubmitted?.();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
      const result = await runTxPipeline({
        action: "pay balance",
        build: async () => {
          const built = await buildBalancePayment(id, session);
          return { unsignedXdr: built.unsignedXdr };
        },
        sign: (unsignedXdr) => signXdr(unsignedXdr, session.walletAddress),
        submit: (signedXdr) => submitBalancePayment(id, signedXdr, session),
        // Unknown outcome: check status via the caller's refetch, never
        // blindly resubmit. Still-unpaid is reported by the refreshed UI.
        confirm: async () => {
          setVerifyingBalance(true);
          try {
            await onActionSubmitted?.();
          } finally {
            setVerifyingBalance(false);
          }
          return "unknown" as const;
        },
        onStage: (stage) => {
          if (stage === "submitting") setBusyAction("confirming-balance");
        },
      });
      if (result.status === "done") {
        setNotice({ text: "Paid through Pactly." });
        onActionSubmitted?.();
      } else if (result.failure.failureClass === "session-expired") {
        onUnauthorized?.();
      } else if (result.failure.failureClass === "connection-lost-unknown-outcome") {
        setNotice({
          text: t("actions.paymentUnknown"),
          alert: true,
        });
      } else {
        setNotice({ text: result.failure.message, alert: true });
      }
    } finally {
      setBusyAction(undefined);
    }
  }

  /** "Mark paid in person" (provider only), behind its own confirm step
   * (the spec's own "Always" rule) -- no signature, no XDR: this is Pactly's
   * own record of a payment that already happened off-chain. */
  async function handleMarkCash(): Promise<void> {
    if (!session || busyAction) return;
    setBusyAction("mark-cash");
    setNotice(undefined);
    try {
      await markBalancePaidCash(id, session);
      setConfirmingCash(false);
      setNotice({ text: t("actions.markedPaidInPerson") });
      onActionSubmitted?.();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        onUnauthorized?.();
        return;
      }
      setNotice({ text: describeFailure(error), alert: true });
    } finally {
      setBusyAction(undefined);
    }
  }

  /** "Mark arrived" (provider only) -- the shop records when the client walks
   * in, at or after the appointment start. No signature needed. */
  async function handleMarkArrived(): Promise<void> {
    if (!session || busyAction) return;
    setBusyAction("mark-arrived");
    setNotice(undefined);
    try {
      await markBookingArrived(id, session);
      setNotice({ text: t("actions.markedArrived") });
      onActionSubmitted?.();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        onUnauthorized?.();
        return;
      }
      setNotice({ text: describeFailure(error), alert: true });
    } finally {
      setBusyAction(undefined);
    }
  }

  async function handleWithdrawDispute(): Promise<void> {
    if (!session || busyAction) return;
    setBusyAction("withdraw-dispute");
    setNotice(undefined);
    setWithdrawConfirm(false);
    try {
      const result = await withdrawDispute(id, session);
      if (result.escrowState === "locked") {
        setNotice({ text: t("actions.disputeWithdrawn") });
      } else {
        setNotice({ text: t("actions.disputeWithdrawFailed") });
      }
      onActionSubmitted?.();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        onUnauthorized?.();
        return;
      }
      setNotice({ text: describeFailure(error), alert: true });
    } finally {
      setBusyAction(undefined);
    }
  }

  const action = lifecycle.action;
  const isPending = Boolean(pendingAction);
  const canAct = Boolean(session) && escrowState === "locked" && !isPending;
  const canComplete = canAct && viewer === "provider" && action === "funded";
  const canApprove = canAct && viewer === "client" && (action === "funded" || action === "completed");
  const canRelease = canAct && viewer === "provider" && action === "approved";
  const canOpenAction = canAct && action !== "disputed" && action !== "released" && action !== "resolved";
  const canDispute = canOpenAction && isDisputeWindowOpen({ slotStartsAt, disputeDeadline, serverTime, syncedAtMs });
  // A missing deadline means there is no free-cancel window to gate on --
  // the cancel shortcut stays available. When both values are present,
  // openness follows the server clock (plus local elapsed since sync).
  const freeCancelOpen =
    cancelDeadline == null || serverTime == null
      ? true
      : isFreeCancelOpen({ cancelDeadline, serverTime, syncedAtMs });
  const freeWindowEnded = cancelDeadline != null && serverTime != null && !freeCancelOpen;
  const canFreeCancel = canOpenAction && freeCancelOpen;
  const hasBalanceToPay = balance.amount !== "0";
  const appointmentNotStarted = slotStartsAt === null || slotStartsAt > Math.floor(Date.now() / 1000);
  const canPayBalance = canAct && viewer === "client" && balanceState === "unpaid" && hasBalanceToPay && appointmentNotStarted && !verifyingBalance;
  const canMarkCash = canAct && viewer === "provider" && balanceState === "unpaid" && hasBalanceToPay;
  const canMarkArrived = canAct && viewer === "provider" && arrivedAt === null && !appointmentNotStarted;
  // Issue #44: can withdraw dispute if the viewer is the opener and the dispute is unresolved
  const canWithdrawDispute = session != null &&
    escrowState !== "refunded" &&
    escrowState !== "released" &&
    lifecycle.action === "disputed" &&
    disputeOpenedByWallet === session.walletAddress &&
    !isPending;
  const isBusy = busyAction !== undefined;

  if (isPending) {
    // A release that was signed and relayed but has not been applied on
    // chain is retryable, always against the same persisted escrow. The
    // backend refuses the retry (and reports "already released") once the
    // chain shows it applied, so this is the only action shown here.
    const canRetryRelease = pendingAction === "release" && viewer === "provider" && Boolean(session);
    return (
      <div className="booking-actions">
        {walletConfirm && (
          <WalletAddressConfirm
            address={walletConfirm.address}
            confirmLabel={t("wallet.confirmAndRelease")}
            busy={isBusy}
            onConfirm={() => void confirmWalletAction()}
            onCancel={() => setWalletConfirm(undefined)}
          />
        )}
        {!notice && (
          <p className="booking-card__notice">
            {canRetryRelease ? t("actions.releaseNotConfirmed") : t("actions.waitingNetwork")}
          </p>
        )}
        {canRetryRelease && (
          <div className="booking-card__actions">
            <button
              type="button"
              className="button-primary"
              disabled={isBusy}
              onClick={() => setWalletConfirm({ kind: "release", address: session!.walletAddress })}
            >
              {busyAction === "release" ? t("actions.confirmWithPasskey") : t("actions.retryRelease")}
            </button>
          </div>
        )}
        {notice && (
          <p
            ref={notice.alert ? errorNoticeRef : undefined}
            className={`booking-card__notice${notice.alert ? " booking-card__notice--alert" : ""}`}
            data-notice={notice.alert ? "alert" : "status"}
            tabIndex={notice.alert ? -1 : undefined}
          >
            {notice.text}
          </p>
        )}
      </div>
    );
  }

  if (
    !canComplete &&
    !canApprove &&
    !canRelease &&
    !canDispute &&
    !canFreeCancel &&
    !canPayBalance &&
    !canMarkCash &&
    !canMarkArrived &&
    !confirmingCash &&
    !canWithdrawDispute &&
    !withdrawConfirm &&
    disputeStep.kind === "idle" &&
    !notice &&
    !arrivedAt &&
    !receivingAddress
  ) {
    return null;
  }

  return (
    <div ref={actionsRef} className="booking-actions" tabIndex={-1}>
      <ReceivingAddress address={receivingAddress} />
      {walletConfirm && (
        <WalletAddressConfirm
          address={walletConfirm.address}
          confirmLabel={
            walletConfirm.kind === "dispute"
              ? t("wallet.confirmAndOpenDispute")
              : walletConfirm.kind === "pay-balance"
                ? t("wallet.confirmAndPay")
                : walletConfirm.kind === "release"
                  ? t("wallet.confirmAndRelease")
                  : t("wallet.confirmAndContinue")
          }
          busy={isBusy}
          onConfirm={() => void confirmWalletAction()}
          onCancel={() => setWalletConfirm(undefined)}
        />
      )}
      {freeWindowEnded && canOpenAction && disputeStep.kind === "idle" && (
        <p className="booking-card__notice">
          {t("actions.freeWindowEnded")}
        </p>
      )}
      {disputeStep.kind === "idle" && (canComplete || canApprove || canRelease || canDispute || canFreeCancel) && (
        <div className="booking-card__actions">
          {canComplete && (
            <button
              type="button"
              className="button-primary"
              disabled={isBusy}
              onClick={() => setWalletConfirm({ kind: "complete", address: session!.walletAddress })}
            >
              {busyAction === "complete" ? t("actions.confirmWithPasskey") : t("actions.markComplete")}
            </button>
          )}
          {canApprove && (
            <button
              type="button"
              className="button-primary"
              disabled={isBusy}
              onClick={() => setWalletConfirm({ kind: "approve", address: session!.walletAddress })}
            >
              {busyAction === "approve" ? t("actions.confirmWithPasskey") : t("actions.approve")}
            </button>
          )}
          {canRelease && (
            <button
              type="button"
              className="button-primary"
              disabled={isBusy}
              onClick={() => setWalletConfirm({ kind: "release", address: session!.walletAddress })}
            >
              {busyAction === "release" ? t("actions.confirmWithPasskey") : t("actions.releaseDeposit")}
            </button>
          )}
          {(canDispute || canFreeCancel) && (
            <>
              {canFreeCancel && (
                <button
                  type="button"
                  className="button-ghost"
                  disabled={isBusy}
                  onClick={() => setWalletConfirm({
                    kind: "dispute",
                    address: session!.walletAddress,
                    reason: viewer === "client" ? "client-cancel" : "provider-cancel",
                  })}
                >
                  {busyAction === "dispute" ? t("actions.opening") : t("actions.cancelBooking")}
                </button>
              )}
              {canDispute && (
                <button type="button" className="button-ghost" disabled={isBusy} aria-label={t("actions.openDispute")} onClick={() => setDisputeStep({ kind: "picking-reason" })}>
                  {t("actions.openDispute")}
                </button>
              )}
            </>
          )}
        </div>
      )}

      {canPayBalance && !confirmingCash && disputeStep.kind === "idle" && (
        <div className="booking-card__balance-actions">
          <p className="booking-card__balance-note">{t("actions.localCurrencyNote")}</p>
          <div className="booking-card__actions">
            <button type="button" className="button-primary" disabled={isBusy} onClick={() => setWalletConfirm({ kind: "pay-balance", address: session!.walletAddress })}>
              {busyAction === "pay-balance"
                ? t("actions.confirmWithPasskey")
                : busyAction === "confirming-balance"
                  ? t("actions.confirming")
                  : t("actions.payBalance", { amount: formatTryAmount(balance.amount) })}
            </button>
          </div>
        </div>
      )}

      {canMarkCash && !confirmingCash && disputeStep.kind === "idle" && (
        <div className="booking-card__actions">
          <button type="button" className="button-ghost" disabled={isBusy} aria-label={t("actions.markPaidInPerson")} onClick={() => setConfirmingCash(true)}>
            {t("actions.markPaidInPerson")}
          </button>
        </div>
      )}

      {canMarkArrived && !confirmingCash && disputeStep.kind === "idle" && (
        <div className="booking-card__actions">
          <button type="button" className="button-primary" disabled={isBusy} onClick={() => void handleMarkArrived()}>
            {busyAction === "mark-arrived" ? t("actions.marking") : t("actions.markClientArrived")}
          </button>
        </div>
      )}

      {arrivedAt && viewer === "client" && (
        <p className="booking-card__notice">
          {t("actions.markedArrivedNotice")}
        </p>
      )}

      {confirmingCash && (
        <div className="booking-card__dispute-panel">
          <p>{t("actions.cashConfirmTitle", { amount: formatTryAmount(balance.amount) })}</p>
          <div className="booking-card__actions">
            <button type="button" className="button-primary" disabled={isBusy} aria-label={t("actions.confirmPaidInPerson")} onClick={() => void handleMarkCash()}>
              {busyAction === "mark-cash" ? t("actions.saving") : t("actions.confirmPaidInPerson")}
            </button>
            <button type="button" className="button-ghost" disabled={isBusy} aria-label={t("common.cancel")} onClick={() => setConfirmingCash(false)}>
              {t("common.neverMind")}
            </button>
          </div>
        </div>
      )}

      {disputeStep.kind === "picking-reason" && (
        <div className="booking-card__dispute-panel">
          <h3 ref={stepHeadingRef} tabIndex={-1} className="booking-card__panel-heading">{t("actions.whatThisAbout")}</h3>
          <div className="booking-card__actions">
            <label>
              {t("actions.noteOptional")}
              <input
                className="input"
                value={disputeNote}
                onChange={(e) => setDisputeNote(e.target.value)}
                placeholder={t("actions.notePlaceholder")}
              />
            </label>
            <label>
              {t("actions.evidenceOptional")}
              <input
                className="input"
                value={disputeEvidenceHash}
                onChange={(e) => setDisputeEvidenceHash(e.target.value)}
                placeholder={t("actions.evidencePlaceholder")}
              />
            </label>
            {DISPUTE_REASON_OPTIONS[viewer].map((option) => (
              <button
                key={option.value}
                type="button"
                className="button-ghost"
                disabled={isBusy}
                onClick={() => setWalletConfirm({ kind: "dispute", address: session!.walletAddress, reason: option.value })}
              >
                {t(option.labelKey)}
              </button>
            ))}
            <button type="button" className="button-ghost" disabled={isBusy} aria-label={t("common.cancel")} onClick={() => setDisputeStep({ kind: "idle" })}>
              {t("common.neverMind")}
            </button>
          </div>
        </div>
      )}

      {disputeStep.kind === "confirming" && (
        <div className="booking-card__dispute-panel">
          <h3 ref={stepHeadingRef} tabIndex={-1} className="booking-card__panel-heading">{t("actions.openDisputeHeading")}</h3>
          <p>{policyStatement(disputeStep.suggestedOutcome, formatTryAmount(deposit.amount), viewer, t)}</p>
          <p>{t("actions.confirmNotice")}</p>
          <WalletAddressConfirm
            address={session!.walletAddress}
            confirmLabel={busyAction === "dispute" ? t("actions.confirmWithPasskey") : t("wallet.confirmAndOpenDispute")}
            cancelLabel={t("common.neverMind")}
            busy={isBusy}
            onConfirm={() => void confirmDispute()}
            onCancel={() => setDisputeStep({ kind: "idle" })}
          />
        </div>
      )}

      {notice && (
        <p
          ref={notice.alert ? errorNoticeRef : undefined}
          className={`booking-card__notice${notice.alert ? " booking-card__notice--alert" : ""}`}
          data-notice={notice.alert ? "alert" : "status"}
          tabIndex={notice.alert ? -1 : undefined}
        >
          {notice.text}
        </p>
      )}

      {canWithdrawDispute && disputeStep.kind === "idle" && (
        <div className="booking-card__dispute-panel">
          <h3 className="booking-card__panel-heading">{t("actions.disputeStatusHeading")}</h3>
          <p>{t("actions.withdrawDescription")}</p>
          {withdrawConfirm ? (
            <div className="booking-card__actions">
              <button type="button" className="button-primary" disabled={isBusy} onClick={() => void handleWithdrawDispute()}>
                {busyAction === "withdraw-dispute" ? t("actions.withdrawing") : t("actions.confirmWithdrawal")}
              </button>
              <button type="button" className="button-ghost" disabled={isBusy} onClick={() => setWithdrawConfirm(false)}>
                {t("common.neverMind")}
              </button>
            </div>
          ) : (
            <button type="button" className="button-ghost" disabled={isBusy} onClick={() => setWithdrawConfirm(true)}>
              {t("actions.withdrawDispute")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
