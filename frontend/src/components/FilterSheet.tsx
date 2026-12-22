import { useId } from "react";

import { FilterFields, type FilterFieldsProps } from "./FilterRail";
import { useI18n } from "../i18n/I18nProvider";
import { useFocusTrap } from "./useFocusTrap";

export interface FilterSheetProps extends FilterFieldsProps {
  open: boolean;
  onClose: () => void;
}

/** Below 1024px, `FilterRail` is hidden and a "Filters" button opens this
 * bottom sheet instead. Escape closes it, focus is trapped inside while it
 * is open and returns to the opener on close (issue #275). */
export function FilterSheet({ open, onClose, ...fieldsProps }: FilterSheetProps) {
  const { t } = useI18n();
  const headingId = useId();
  const sheetRef = useFocusTrap<HTMLDivElement>(open, { onEscape: onClose });

  if (!open) {
    return null;
  }

  return (
    <div className="filter-sheet__backdrop" onClick={onClose}>
      <div
        ref={sheetRef}
        className="filter-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="filter-sheet__header">
          <h2 id={headingId} className="filter-sheet__heading">
            {t("filters.title")}
          </h2>
          <button type="button" className="button-primary" onClick={onClose}>
            {t("filters.showResults")}
          </button>
        </div>
        <div className="filter-sheet__body">
          <FilterFields {...fieldsProps} />
        </div>
      </div>
    </div>
  );
}
