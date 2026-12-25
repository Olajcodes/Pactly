import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router";

import { App } from "./App";
import { AnnouncerProvider } from "./components/Announcer";
import { I18nProvider } from "./i18n/I18nProvider";
import { queryRetryDelay, shouldRetryQuery } from "./api/client";
import { SessionProvider } from "./session/SessionProvider";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/editorial.css";

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Root element #root not found in index.html");
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Issue #276: retry only temporary network/server failures, once,
      // honouring Retry-After. Refusals (4xx) never retry.
      retry: shouldRetryQuery,
      retryDelay: queryRetryDelay,
      // A 404 (unapproved/unknown provider, not-a-provider) will not
      // resolve itself by retrying -- see each hook's own `retry: false`.
      // The default here only covers queries that do not set it
      // explicitly (none yet, but kept conservative for what comes next).
      retry: 1,
      // Per-resource stale times live in api/keys.ts (STALE_TIMES);
      // this is only the floor for queries that do not set their own.
      staleTime: 30_000,
      refetchIntervalInBackground: false,
    },
  },
});

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <AnnouncerProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </AnnouncerProvider>
      </I18nProvider>
      <BrowserRouter>
        <SessionProvider>
          <App />
        </SessionProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
