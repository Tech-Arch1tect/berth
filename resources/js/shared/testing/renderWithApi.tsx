import type { ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { vi } from 'vitest';
import { configureApiClient } from '../../api/client';

export interface ApiReply {
  status?: number;
  body?: unknown;
}

export interface ApiRequest {
  method: string;
  url: string;
  body: unknown;
}

const readBody = (body: RequestInit['body']) => {
  if (!body) return undefined;
  return body instanceof FormData ? Object.fromEntries(body) : JSON.parse(String(body));
};

export type ApiRoutes = Record<string, ApiReply | (() => ApiReply | Promise<ApiReply>)>;

export const serverError = (status: number, message: string, details?: Record<string, string>) => ({
  status,
  body: { success: false, error: { code: 'error', message, details } },
});

export function renderWithApi(page: ReactElement, routes: ApiRoutes) {
  const requests: ApiRequest[] = [];
  window.matchMedia = vi.fn().mockReturnValue({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  configureApiClient({
    fetch: async (url, init) => {
      const method = init?.method ?? 'GET';
      requests.push({ method, url, body: readBody(init?.body) });
      const route = routes[`${method} ${url}`];
      if (!route) throw new Error(`Unexpected request: ${method} ${url}`);
      const { status = 200, body = { success: true } } =
        typeof route === 'function' ? await route() : route;
      return new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
  return {
    requests,
    sent: (method: string) => requests.filter((request) => request.method === method),
  };
}
