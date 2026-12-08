import type { Backend } from './backend';
import { createHttpBackend } from './httpBackend';
import { createMockBackend } from './mockBackend';

export type { Backend } from './backend';
export { BackendError } from './backend';

/** Picks the implementation from VITE_BACKEND: "mock" (default) or "http". */
export function createBackendFromEnv(): Backend {
  if (import.meta.env.VITE_BACKEND === 'http') {
    return createHttpBackend(import.meta.env.VITE_API_URL ?? '/api');
  }
  return createMockBackend({ storage: window.localStorage, latencyMs: 250 });
}
