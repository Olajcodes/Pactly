/**
 * Small deterministic accessibility audit for component tests (issue #275).
 * Checks names, labels, dialog labelling, duplicate ids and tab order.
 */
export interface AccessibilityViolation {
  rule: string;
  detail: string;
}

function hasAccessibleName(element: Element): boolean {
  if (element.getAttribute("aria-label")?.trim()) return true;
  const labelledBy = element.getAttribute("aria-labelledby");
  if (labelledBy) {
    const target = document.getElementById(labelledBy);
    if (target && target.textContent?.trim()) return true;
  }
  if (element.id) {
    const label = Array.from(element.ownerDocument.querySelectorAll("label")).find(
      (candidate) => candidate.getAttribute("for") === element.id,
    );
    if (label?.textContent?.trim()) return true;
  }
  if (element.closest("label")?.textContent?.trim()) return true;
  if (element.textContent?.trim()) return true;
  if (element.getAttribute("title")?.trim()) return true;
  if (element instanceof HTMLImageElement && element.alt.trim()) return true;
  return false;
}

export function auditAccessibility(root: ParentNode): AccessibilityViolation[] {
  const violations: AccessibilityViolation[] = [];
  const document = root instanceof Document ? root : root.ownerDocument!;
  const scope = root as Element | Document;

  const elements = scope.querySelectorAll ? scope.querySelectorAll("*") : [];
  const seenIds = new Map<string, number>();

  for (const element of Array.from(elements)) {
    const tag = element.tagName.toLowerCase();
    const id = element.getAttribute("id");
    if (id) {
      const count = (seenIds.get(id) ?? 0) + 1;
      seenIds.set(id, count);
      if (count === 2) violations.push({ rule: "duplicate-id", detail: `id="${id}" is used more than once` });
    }

    if (tag === "input" || tag === "select" || tag === "textarea") {
      const type = element.getAttribute("type");
      if (type === "hidden") continue;
      if (!hasAccessibleName(element)) {
        violations.push({ rule: "label", detail: `<${tag}>${id ? ` id="${id}"` : ""} has no programmatic label` });
      }
    }

    if (tag === "button" || tag === "a") {
      if (!hasAccessibleName(element)) {
        violations.push({ rule: "name", detail: `<${tag}> has no accessible name` });
      }
    }

    if (tag === "img" && !element.hasAttribute("alt")) {
      violations.push({ rule: "img-alt", detail: "<img> has no alt attribute" });
    }

    if (element.getAttribute("role") === "dialog") {
      if (element.getAttribute("aria-modal") !== "true") {
        violations.push({ rule: "dialog-modal", detail: "dialog is missing aria-modal=\"true\"" });
      }
      const labelledBy = element.getAttribute("aria-labelledby");
      const labelTarget = labelledBy ? document.getElementById(labelledBy) : null;
      if (!element.getAttribute("aria-label")?.trim() && !(labelTarget && labelTarget.textContent?.trim())) {
        violations.push({ rule: "dialog-label", detail: "dialog is not labelled from a visible heading" });
      }
    }

    const tabindex = element.getAttribute("tabindex");
    if (tabindex && Number(tabindex) > 0) {
      violations.push({ rule: "tabindex", detail: `positive tabindex=${tabindex}` });
    }
  }

  return violations;
}

export function formatViolations(violations: AccessibilityViolation[]): string {
  return violations.map((violation) => `${violation.rule}: ${violation.detail}`).join("\n");
}
