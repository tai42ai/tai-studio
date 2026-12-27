/**
 * The view-model for the create-sub-MCP form: the tools/list queries, the form
 * state, the create mutation (a silent-swap upsert), and the slug-swap pre-check.
 */
import { useApi } from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type SyntheticEvent, useState } from 'react';

import { subMcpAvailableToolsKey, subMcpKey } from './keys';

/**
 * The already-registered slugs, read from the shared list cache; they drive the
 * slug-swap pre-check (register is a silent-swap upsert server-side).
 */
function useRegisteredSlugs() {
  const api = useApi();
  const slugsRead = useQuery({
    queryKey: subMcpKey,
    queryFn: ({ signal }) => api.listSubMcp(signal),
  });
  const existingSlugs =
    slugsRead.data === undefined ? undefined : new Set(Object.keys(slugsRead.data));
  return { slugsRead, existingSlugs };
}

const UNREAD = 'The existing sub-MCPs are not read yet, so nothing was created. Create again.';

export function useCreateSubMcp() {
  const api = useApi();
  const queryClient = useQueryClient();
  const toolsQuery = useQuery({
    queryKey: subMcpAvailableToolsKey,
    queryFn: ({ signal }) => api.listTools(signal),
  });
  const { slugsRead, existingSlugs } = useRegisteredSlugs();

  const [slug, setSlug] = useState('');
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [transport, setTransport] = useState('http');
  const [slugError, setSlugError] = useState<string | undefined>(undefined);
  const [toolsError, setToolsError] = useState<string | undefined>(undefined);
  const [confirmSwap, setConfirmSwap] = useState(false);
  const [heldUnread, setHeldUnread] = useState(false);

  const trimmedSlug = slug.trim();
  /** What a create of the form as it stands sends. */
  const input = { slug: trimmedSlug, tools: [...selected], transport };

  const create = useMutation({
    mutationFn: (sent: typeof input) => api.createSubMcp(sent.slug, sent.tools, sent.transport),
    onSuccess: async (_mount, sent) => {
      // A form edited while the create ran is the next create's.
      if (JSON.stringify(input) === JSON.stringify(sent)) {
        setSlug('');
        setSelected([]);
        setTransport('http');
      }
      await queryClient.invalidateQueries({ queryKey: subMcpKey });
    },
  });

  const toggleTool = (tool: string, checked: boolean): void => {
    setSelected((prev) =>
      checked ? [...prev, tool] : prev.filter((existing) => existing !== tool),
    );
  };

  const wouldSwap = existingSlugs?.has(trimmedSlug) === true;

  const runCreate = (): void => {
    create.mutate(input);
  };

  const onSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    // A submit starts with no verdict of an earlier save.
    create.reset();
    const nextSlugError = trimmedSlug === '' ? 'A slug is required.' : undefined;
    const nextToolsError =
      selected.length === 0 ? 'Select at least one tool for the sub-MCP.' : undefined;
    setSlugError(nextSlugError);
    setToolsError(nextToolsError);
    setHeldUnread(false);
    if (nextSlugError !== undefined || nextToolsError !== undefined) return;
    // Unread, the list cannot tell an add from a replace: nothing is sent until it is read.
    if (existingSlugs === undefined) {
      setHeldUnread(true);
      void slugsRead.refetch({ cancelRefetch: false });
      return;
    }
    // A matching slug is a REPLACE, not an add — confirm before the swap.
    if (wouldSwap) {
      setConfirmSwap(true);
      return;
    }
    runCreate();
  };

  return {
    toolsQuery,
    /** The registered slugs' read the replace check rests on. */
    slugsRead,
    slug,
    setSlug,
    selected,
    transport,
    setTransport,
    slugError: slugError ?? (heldUnread && existingSlugs === undefined ? UNREAD : undefined),
    toolsError,
    confirmSwap,
    setConfirmSwap,
    toggleTool,
    trimmedSlug,
    wouldSwap,
    runCreate,
    onSubmit,
    create,
  };
}
