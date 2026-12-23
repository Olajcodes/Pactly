import { formatSlotTime } from "../lib/time";
import { stellarExplorerContractUrl, stellarExplorerTransactionUrl, trustlessWorkViewerUrl } from "../lib/stellar";
import { useI18n } from "../i18n/I18nProvider";

export interface EscrowProofProps {
  contractId?: string;
  txHash?: string;
  serviceName?: string;
  slotStartsAt?: number;
  /** Once released, the release transaction is linked -- or stated as not
   * recorded yet when its hash is missing. */
  released?: boolean;
  releaseTxHash?: string | null;
}

/** DESIGN.md's `Escrow proof`: a secondary mono label under the funded
 * state, plus plain-language links to the escrow record, the payment record
 * and Trustless Work's Escrow Viewer. Always secondary evidence, never a
 * competing CTA. */
export function EscrowProof({ contractId, txHash, serviceName, slotStartsAt, released, releaseTxHash }: EscrowProofProps) {
  const { t } = useI18n();
  return (
    <p className="escrow-proof">
      <span>{t("escrow.held")}</span>
      {serviceName && (
        <span className="escrow-proof__service">
          {serviceName}
          {slotStartsAt !== undefined && (
            <span className="escrow-proof__slot">
              · {formatSlotTime(slotStartsAt)}
            </span>
          )}
        </span>
      )}
      {contractId && (
        <a href={stellarExplorerContractUrl(contractId)} target="_blank" rel="noreferrer">
          {t("escrow.viewRecord")} &#8599;
        </a>
      )}
      {txHash && (
        <a href={stellarExplorerTransactionUrl(txHash)} target="_blank" rel="noreferrer">
          {t("escrow.viewPayment")} &#8599;
        </a>
      )}
      {released &&
        (releaseTxHash ? (
          <a href={stellarExplorerTransactionUrl(releaseTxHash)} target="_blank" rel="noreferrer">
            {t("escrow.viewRelease")} &#8599;
          </a>
        ) : (
          <span>{t("escrow.releaseNotRecorded")}</span>
        ))}
      {contractId && (
        <a href={trustlessWorkViewerUrl(contractId)} target="_blank" rel="noreferrer">
          {t("escrow.viewViewer")} &#8599;
        </a>
      )}
      {!serviceName && (
        <span className="escrow-proof__missing-service">
          {t("escrow.serviceNotRecorded")}
        </span>
      )}
    </p>
  );
}
