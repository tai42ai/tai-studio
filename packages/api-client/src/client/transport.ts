/** The shared transport seam every sub-client method flows through. */
import type { z } from 'zod';

import type { ApiConfig } from '../http';
import { apiRequest, apiUpload } from '../http';

/**
 * Build the per-request transport for one client: the bound `config`, the
 * `req` chokepoint that validates every response against its schema, and `upload`, the
 * same for a multipart form.
 */
export function makeTransport(config: ApiConfig) {
  const req = <S extends Parameters<typeof apiRequest>[2]>(
    path: string,
    schema: S,
    options?: Parameters<typeof apiRequest>[3],
  ): Promise<z.output<S>> => apiRequest(config, path, schema, options);
  const upload = <S extends Parameters<typeof apiUpload>[2]>(
    path: string,
    schema: S,
    form: FormData,
    options?: Parameters<typeof apiUpload>[4],
  ): Promise<z.output<S>> => apiUpload(config, path, schema, form, options);
  return { config, req, upload };
}

export type Transport = ReturnType<typeof makeTransport>;
