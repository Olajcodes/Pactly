/**
 * Fake API layer for component and flow tests (issue #273). It intercepts
 * `fetch` at the network boundary and serves typed fixtures built from
 * `src/api/types.ts`. No test talks to a real server.
 */
export interface FakeRequest {
  method: string;
  /** Path after `/api`, including the query string. */
  path: string;
  pathname: string;
  query: URLSearchParams;
  headers: Record<string, string>;
  body: unknown;
  signal?: AbortSignal | null;
}

export interface FakeRouteContext {
  request: FakeRequest;
  params: Record<string, string>;
}

export interface FakeResponseSpec {
  status?: number;
  body?: unknown;
  raw?: string;
  headers?: Record<string, string>;
  /** Delay before answering, in milliseconds. */
  delayMs?: number;
  /** Throw a network error instead of answering. */
  networkError?: boolean;
}

export type FakeHandlerResult = FakeResponseSpec | Response | undefined;
export type FakeHandler = (context: FakeRouteContext) => FakeHandlerResult | Promise<FakeHandlerResult>;

interface Route {
  method: string;
  pattern: string;
  segments: string[];
  handler: FakeHandler;
}

export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

export function errorResponse(code: string, message: string, status: number, headers: Record<string, string> = {}): Response {
  return jsonResponse({ code, message }, status, headers);
}

function matchRoute(route: Route, pathname: string): Record<string, string> | undefined {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length !== route.segments.length) return undefined;
  const params: Record<string, string> = {};
  for (let i = 0; i < route.segments.length; i += 1) {
    const expected = route.segments[i]!;
    const actual = parts[i]!;
    if (expected.startsWith(":")) {
      params[expected.slice(1)] = decodeURIComponent(actual);
    } else if (expected !== actual) {
      return undefined;
    }
  }
  return params;
}

export interface FakeApi {
  on(method: string, pattern: string, handler: FakeHandler): FakeApi;
  requests: FakeRequest[];
  calls(method: string, patternOrPath: string): FakeRequest[];
  install(): () => void;
  reset(): void;
}

export function createFakeApi(): FakeApi {
  const routes: Route[] = [];
  const requests: FakeRequest[] = [];
  let originalFetch: typeof fetch | undefined;

  const api: FakeApi = {
    on(method, pattern, handler) {
      routes.push({
        method: method.toUpperCase(),
        pattern,
        segments: pattern.split("/").filter(Boolean),
        handler,
      });
      return api;
    },
    requests,
    calls(method, patternOrPath) {
      const wanted = patternOrPath.startsWith("/") ? patternOrPath : `/${patternOrPath}`;
      return requests.filter((request) => {
        if (request.method !== method.toUpperCase()) return false;
        return request.pathname === wanted || matchRoute({ method: "", pattern: patternOrPath, segments: patternOrPath.split("/").filter(Boolean), handler: () => undefined }, request.pathname) !== undefined;
      });
    },
    install() {
      originalFetch = globalThis.fetch;
      globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
        const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        const url = new URL(rawUrl, "http://localhost:5173");
        const apiPath = url.pathname.replace(/^\/api/, "") || "/";
        const headers: Record<string, string> = {};
        for (const [key, value] of Object.entries((init.headers ?? {}) as Record<string, string>)) {
          headers[key.toLowerCase()] = value;
        }
        let body: unknown;
        if (typeof init.body === "string") {
          try {
            body = JSON.parse(init.body);
          } catch {
            body = init.body;
          }
        }
        const request: FakeRequest = {
          method: (init.method ?? "GET").toUpperCase(),
          path: `${apiPath}${url.search}`,
          pathname: apiPath,
          query: url.searchParams,
          headers,
          body,
          signal: init.signal,
        };
        requests.push(request);

        const method = request.method === "HEAD" ? "GET" : request.method;
        let matched: { route: Route; params: Record<string, string> } | undefined;
        for (const route of routes) {
          if (route.method !== method && route.method !== "*") continue;
          const params = matchRoute(route, apiPath);
          if (params) {
            matched = { route, params };
            break;
          }
        }
        if (!matched) {
          return jsonResponse({ code: "NOT_FOUND", message: `No fake route for ${method} ${request.path}` }, 404);
        }
        const result = await matched.route.handler({ request, params: matched.params });
        if (result instanceof Response) return result;
        if (!result) {
          return jsonResponse({ code: "EMPTY", message: `Fake route returned nothing for ${method} ${request.path}` }, 500);
        }
        if (result.delayMs) {
          await new Promise((resolve) => setTimeout(resolve, result.delayMs));
        }
        if (result.networkError) {
          throw new TypeError("Failed to fetch");
        }
        if (result.raw !== undefined) {
          return new Response(result.raw, {
            status: result.status ?? 200,
            headers: result.headers ?? { "content-type": "text/html" },
          });
        }
        return jsonResponse(result.body ?? {}, result.status ?? 200, result.headers ?? {});
      }) as typeof fetch;
      return () => {
        if (originalFetch) globalThis.fetch = originalFetch;
      };
    },
    reset() {
      requests.length = 0;
    },
  };
  return api;
}
