import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router";

import { App } from "./App";
import { AnnouncerProvider } from "./components/Announcer";
import { I18nProvider } from "./i18n/I18nProvider";
import { queryRetryDelay, shouldRetryQuery } from "./api/client";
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
    </QueryClientProvider>
  </StrictMode>,
);
