/** What is known of the chosen tool's arguments, read from its schema when it is chosen. */
import { ApiError, type ToolSchema } from '@tai42/api-client';
import {
  errorMessage,
  isForbiddenError,
  type RefreshableRead,
  toolSchemaKey,
  useApi,
} from '@tai42/studio-sdk';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { stringArguments } from './string-arguments';

export type FileInput =
  /** No tool is chosen, or its schema is being read. */
  | { readonly kind: 'waiting' }
  /** The arguments that can take the link to the file. */
  | { readonly kind: 'read'; readonly names: readonly string[] }
  /** The session may not read a tool's schema, so the argument is typed. */
  | { readonly kind: 'typed' }
  /** The server has no such tool for the reader. */
  | { readonly kind: 'unknown-tool'; readonly message: string }
  | { readonly kind: 'failed'; readonly message: string; readonly retry: () => void };

/** The state of the chosen tool's arguments, and the read behind it. */
export function useFileInput(tool: string | null): {
  readonly input: FileInput;
  readonly read: RefreshableRead;
} {
  const api = useApi();
  const read = useQuery({
    queryKey: toolSchemaKey(tool ?? ''),
    queryFn: ({ signal }) => api.getToolSchema(tool ?? '', signal),
    enabled: tool !== null,
  });
  return { input: fileInputOf(read), read };
}

function fileInputOf(read: UseQueryResult<ToolSchema>): FileInput {
  const { data, error, refetch } = read;
  if (data !== undefined) return { kind: 'read', names: stringArguments(data) };
  if (!read.isLoadingError) return { kind: 'waiting' };
  if (isForbiddenError(error)) return { kind: 'typed' };
  const message = errorMessage(error);
  if (error instanceof ApiError && error.status === 404) return { kind: 'unknown-tool', message };
  return { kind: 'failed', message, retry: () => void refetch() };
}
