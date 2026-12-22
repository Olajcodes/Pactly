import { useId, useState } from "react";

import { truncateWalletAddress } from "../lib/walletConfirmation";
import { useI18n } from "../i18n/I18nProvider";
import { useFocusTrap } from "./useFocusTrap";

interface WalletAddressConfirmProps {
  address: string;
  title?: string;
  confirmLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function WalletAddressConfirm({
  address,
  title,
  confirmLabel,
  cancelLabel,
  busy = false,
  onConfirm,
  onCancel,
}: WalletAddressConfirmProps) {
  const { t } = useI18n();
  const headingId = useId();
  const [showFullAddress, setShowFullAddress] = useState(false);
  const dialogRef = useFocusTrap<HTMLDivElement>(true, { onEscape: busy ? undefined : onCancel });
  const heading = title ?? t("wallet.title");

  return (
    <div
      ref={dialogRef}
      className="wallet-address-confirm"
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
    >
      <h2 id={headingId} className="wallet-address-confirm__title">
        {heading}
      </h2>
      <p className="wallet-address-confirm__address tabular-nums">
        {showFullAddress ? address : truncateWalletAddress(address)}
      </p>
      <button
        type="button"
        className="button-ghost wallet-address-confirm__show"
        onClick={() => setShowFullAddress((shown) => !shown)}
      >
        {showFullAddress ? t("wallet.hideFull") : t("wallet.showFull")}
      </button>
      <div className="booking-card__actions">
        <button type="button" className="button-primary" disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </button>
        <button type="button" className="button-ghost" disabled={busy} onClick={onCancel}>
          {cancelLabel ?? t("common.cancel")}
        </button>
      </div>
    </div>
  );
}
