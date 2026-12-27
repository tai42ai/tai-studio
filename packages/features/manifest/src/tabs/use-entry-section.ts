/**
 * The view-model for one manifest-section add editor: the add-entries form
 * state, the add mutation, and the parse-then-add handler.
 */
import type { ReloadConfigResult } from '@tai42/api-client';
import { errorMessage, inexactNumberError } from '@tai42/studio-sdk';
import { type QueryClient, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { manifestKey } from '../keys';
import { invalidateMcpStatus } from '../mcp/mcp-status-refresh';

/** The apply-result slice these editors render — the fleet fan-out the shared report
 *  handler interprets, the operation's `awaiting_respawn` verdict, the recycle roll it ran
 *  and the store's `span_release_error`. The client methods return a wider result
 *  (`status`/`env_keys` too); this names only what the surface reads. */
export type ApplyFanout = Pick<
  ReloadConfigResult,
  'fanout' | 'awaiting_respawn' | 'recycle' | 'span_release_error'
>;

/** Reads again what a section write changes: the manifest, and the status of the MCP servers,
 *  which the write's reload mounts anew. */
export async function refreshAfterSectionWrite(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: manifestKey }),
    invalidateMcpStatus(queryClient),
  ]);
}

/** Parse the add-entries buffer into a list of entries, each an object carrying a
 *  non-empty `title` string. Accepts a single object or an array of them; anything
 *  else, and a number that cannot be held exactly, is a loud message (no request is sent). */
export function parseEntries(text: string): { entries: unknown[] } | { error: string } {
  const trimmed = text.trim();
  if (trimmed === '') return { error: 'Enter one entry object, or an array of them.' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    return { error: `Invalid JSON: ${errorMessage(error)}` };
  }
  const list = Array.isArray(parsed) ? parsed : [parsed];
  if (list.length === 0) return { error: 'Enter at least one entry.' };
  for (const [index, entry] of list.entries()) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      return { error: `Entry ${String(index + 1)} must be a JSON object with a "title".` };
    }
    const title = (entry as Record<string, unknown>).title;
    if (typeof title !== 'string' || title.trim() === '') {
      return { error: `Entry ${String(index + 1)} must carry a non-empty "title" string.` };
    }
  }
  const inexact = inexactNumberError(trimmed);
  if (inexact !== undefined) return { error: inexact };
  return { entries: list };
}

export function useEntrySection(
  add: (entries: unknown[], replace: boolean) => Promise<ApplyFanout>,
) {
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [replace, setReplace] = useState(false);
  const [parseError, setParseError] = useState<string | undefined>(undefined);

  const addMutation = useMutation({
    mutationFn: (args: { text: string; entries: unknown[]; replace: boolean }) =>
      add(args.entries, args.replace),
    onSuccess: async (_reply, sent) => {
      await refreshAfterSectionWrite(queryClient);
      // Text typed while the add ran is the next add's.
      setText((current) => (current === sent.text ? '' : current));
    },
  });

  const onAdd = (): void => {
    // A submit starts with no verdict of an earlier save.
    addMutation.reset();
    const parsed = parseEntries(text);
    if ('error' in parsed) {
      setParseError(parsed.error);
      return;
    }
    setParseError(undefined);
    addMutation.mutate({ text, entries: parsed.entries, replace });
  };

  return {
    text,
    setText,
    replace,
    setReplace,
    parseError,
    addMutation,
    onAdd,
  };
}
