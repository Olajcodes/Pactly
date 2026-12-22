/**
 * Registers a jsdom DOM as globals for component and flow tests (issue
 * #273). Loaded with `node --import ./test/harness/register-dom.ts` before
 * the test files, so React DOM and Testing Library work headlessly.
 */
import { JSDOM } from "jsdom";

const dom = new JSDOM(
  '<!doctype html><html lang="en"><head></head><body><div id="root"></div></body></html>',
  { url: "http://localhost:5173/", pretendToBeVisual: true },
);

const win = dom.window as unknown as Window & typeof globalThis;
const g = globalThis as unknown as Record<string, unknown>;

function define(name: string, value: unknown): void {
  try {
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  } catch {
    // Some globals are read-only; tests that need them set their own.
  }
}

for (const name of Object.getOwnPropertyNames(win)) {
  if (name in globalThis) continue;
  try {
    define(name, (win as unknown as Record<string, unknown>)[name]);
  } catch {
    // ignore
  }
}

define("window", win);
define("document", win.document);
define("self", win);
define("HTMLElement", win.HTMLElement);
define("HTMLInputElement", win.HTMLInputElement);
define("HTMLButtonElement", win.HTMLButtonElement);
define("HTMLAnchorElement", win.HTMLAnchorElement);
define("Element", win.Element);
define("Node", win.Node);
define("Text", win.Text);
define("Event", win.Event);
define("CustomEvent", win.CustomEvent);
define("KeyboardEvent", win.KeyboardEvent);
define("MouseEvent", win.MouseEvent);
define("FocusEvent", win.FocusEvent);
define("InputEvent", win.InputEvent);
define("MutationObserver", win.MutationObserver);
define("getComputedStyle", win.getComputedStyle.bind(win));
define("requestAnimationFrame", win.requestAnimationFrame.bind(win));
define("cancelAnimationFrame", win.cancelAnimationFrame.bind(win));
define("localStorage", win.localStorage);
define("sessionStorage", win.sessionStorage);

try {
  Object.defineProperty(globalThis, "navigator", { configurable: true, writable: true, value: win.navigator });
} catch {
  // Node exposes its own navigator; tests patch it when needed.
}

if (typeof win.matchMedia !== "function") {
  Object.defineProperty(win, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

if (typeof (win as unknown as { ResizeObserver?: unknown }).ResizeObserver !== "function") {
  class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  define("ResizeObserver", ResizeObserverStub);
  Object.defineProperty(win, "ResizeObserver", { configurable: true, value: ResizeObserverStub });
}

if (!win.Element.prototype.scrollIntoView) {
  win.Element.prototype.scrollIntoView = () => {};
}
if (!win.navigator.clipboard) {
  Object.defineProperty(win.navigator, "clipboard", {
    configurable: true,
    value: { writeText: async () => {} },
  });
}

// React 19 expects this flag for act() in non-browser environments.
g.IS_REACT_ACT_ENVIRONMENT = true;
