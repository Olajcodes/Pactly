import { createContext, useCallback, useContext, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";

/**
 * One announcer owns the polite and assertive live regions for a page
 * (issue #275). Flows send messages here instead of rendering their own
 * `aria-live` elements, so two status changes cannot speak at once.
 */
export type AnnounceTone = "polite" | "assertive";

export interface AnnouncerValue {
  announce: (message: string, tone?: AnnounceTone) => void;
}

const AnnouncerContext = createContext<AnnouncerValue>({ announce: () => {} });

interface Entry {
  message: string;
  key: number;
}

const visuallyHidden: CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
  border: 0,
};

export function AnnouncerProvider({ children }: { children: ReactNode }) {
  const [polite, setPolite] = useState<Entry>({ message: "", key: 0 });
  const [assertive, setAssertive] = useState<Entry>({ message: "", key: 0 });
  const seq = useRef(0);

  const announce = useCallback((message: string, tone: AnnounceTone = "polite") => {
    const text = message.trim();
    if (!text) return;
    seq.current += 1;
    const entry = { message: text, key: seq.current };
    if (tone === "assertive") {
      setAssertive(entry);
    } else {
      setPolite(entry);
    }
  }, []);

  const value = useMemo(() => ({ announce }), [announce]);

  return (
    <AnnouncerContext.Provider value={value}>
      {children}
      <div
        className="visually-hidden"
        data-announcer="polite"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        style={visuallyHidden}
      >
        <span key={polite.key}>{polite.message}</span>
      </div>
      <div
        className="visually-hidden"
        data-announcer="assertive"
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
        style={visuallyHidden}
      >
        <span key={assertive.key}>{assertive.message}</span>
      </div>
    </AnnouncerContext.Provider>
  );
}

export function useAnnouncer(): AnnouncerValue {
  return useContext(AnnouncerContext);
}
