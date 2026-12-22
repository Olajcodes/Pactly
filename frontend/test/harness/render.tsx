/**
 * Render helpers for component and flow tests (issue #273): a page renders
 * with router, query client, language and announcer already set up.
 */
import React from "react";
import type { ReactElement, ReactNode } from "react";
import { render, type RenderResult } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";

import { AnnouncerProvider } from "../../src/components/Announcer";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import type { Locale } from "../../src/i18n/catalogue";
import type { Session } from "../../src/wallet";

export const SESSION_STORAGE_KEY = "pactly.session";

const activeTestClients = new Set<QueryClient>();

export function createTestQueryClient(): QueryClient {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity, staleTime: Infinity },
      mutations: { retry: false, gcTime: Infinity },
    },
  });
  activeTestClients.add(client);
  return client;
}

/** Clears query observers, cache and mutation garbage-collection timers so
 * the test process can exit without forcing it (issue #273). */
export function cleanupTestClients(): void {
  for (const client of activeTestClients) {
    client.clear();
  }
  activeTestClients.clear();
}

export function setTestSession(session: Session | undefined): void {
  if (session) {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } else {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  }
}

export interface RenderWithProvidersOptions {
  route?: string;
  /** When set, `ui` renders as the element of a matching route. */
  path?: string;
  session?: Session;
  locale?: Locale;
  queryClient?: QueryClient;
}

export interface RenderResultWithClient extends RenderResult {
  queryClient: QueryClient;
}

export function renderWithProviders(
  ui: ReactElement,
  options: RenderWithProvidersOptions = {},
): RenderResultWithClient {
  const { route = "/", path, session, locale = "en" } = options;
  setTestSession(session);
  const queryClient = options.queryClient ?? createTestQueryClient();

  const content: ReactNode = path ? (
    <Routes>
      <Route path={path} element={ui} />
    </Routes>
  ) : (
    ui
  );

  const result = render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider locale={locale}>
        <AnnouncerProvider>
          <MemoryRouter initialEntries={[route]}>{content}</MemoryRouter>
        </AnnouncerProvider>
      </I18nProvider>
    </QueryClientProvider>,
  );

  return { ...result, queryClient };
}
