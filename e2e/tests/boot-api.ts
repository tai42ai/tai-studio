/**
 * The API context the suites seed and clean up through, signed in with the boot key.
 */
import { type APIRequestContext, request as apiRequest } from '@playwright/test';

import { BASE_URL } from '../playwright.config';
import { API_KEY } from './helpers';

/** An API context that signs in with the boot key. The caller disposes it. */
export function bootApi(): Promise<APIRequestContext> {
  return apiRequest.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { 'x-api-key': API_KEY, 'content-type': 'application/json' },
  });
}

/** Run `act` with an API context that signs in with the boot key, disposed once it ends. */
export async function withBootApi(act: (api: APIRequestContext) => Promise<void>): Promise<void> {
  const api = await bootApi();
  try {
    await act(api);
  } finally {
    await api.dispose();
  }
}
