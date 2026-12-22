/**
 * The MCP config editor's state machine, as hooks: the two-view working-list draft
 * (form ⇄ JSON), the combined secret-paste op, the manifest save with its
 * session-generated orphan-key sweep, and the composed hook the editor consumes.
 */
import { type ApiClient, ApiError, apiRoutes, type ReloadConfigResult } from '@tai42/api-client';
import {
  collectEnvRefs,
  envConfigKey,
  mcpListingRefusalOf,
  mcpStatusKey,
  parseEnvMarker,
  preservedManifestKey,
  useApi,
  useCanWrite,
  useRegisterDirty,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { RefObject } from 'react';
import { useRef, useState } from 'react';

import { manifestKey } from '../keys';
import { parseEntries } from './mcp-config-parse';
import { type DraftEntries, useDraftEntries } from './mcp-draft-entries';
import { resolveManifestPointer } from './mcp-env-markers';

export type ConfigView = 'form' | 'json';

/** How many times the paste's confirmation read retries a `503` before it gives up and
 *  raises. A fleet reload holds the gate for a few seconds per cycle. */
const RELOAD_RETRIES = 10;

/** The wait between those retries when the refusal named no `Retry-After`. */
const DEFAULT_RETRY_SECONDS = 2;

/**
 * Whether `error` is a `503`: the answering side cannot serve now. The confirmation read, a read
 * that changes nothing, is sent again on it, whoever answered.
 */
const isUnavailable = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 503;

/**
 * Whether `error` is a refusal the studio can tell came from the combined secret op before it
 * wrote: a `503` carrying the server's own mark (the reload gate, a leaving worker, a server
 * listing still starting or not loaded), a request it cannot apply (`400`), or a tool selection
 * still held (`409`). Any other failure — an unmarked `503` or a `502` among them, which a gateway
 * in front of the server can answer after the server wrote — is treated as one whose write may
 * stand.
 */
const isRefusedBeforeWriting = (
  api: Pick<
    ApiClient,
    'isReloadingError' | 'isWorkerLeavingError' | 'isMcpStartingError' | 'isMcpNotLoadedError'
  >,
  error: unknown,
): boolean =>
  api.isReloadingError(error) ||
  api.isWorkerLeavingError(error) ||
  mcpListingRefusalOf(api, error) !== null ||
  (error instanceof ApiError && (error.status === 400 || error.status === 409));

export interface SecretPaste {
  readonly onPasteSecret: (manifestPointer: string, keyHint: string, secret: string) => void;
  readonly secretStoreBlockedReason: string | undefined;
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly error: unknown;
  /** The latest paste's reply, kept when its confirmation read fails: the op itself landed. */
  readonly reply: ReloadConfigResult | null;
}

/**
 * The combined env+manifest op for a PASTED secret: the server writes the env value
 * FIRST, then the `!ENV ${KEY}` manifest leaf at `manifest_pointer` (head `mcp`)
 * SECOND — atomically, one reload/broadcast. On success the generated key rides back
 * on an AUTHORITATIVE preserved re-read (the op's response carries only a COUNT), and
 * it is recorded here as the sole key the save-time orphan sweep may delete. While the
 * op is storing — or has failed after the server may have written — no second paste and
 * no save may run: the draft still carries the leaf the server is replacing. A refusal of
 * the op before it writes wrote nothing, so it shuts neither door: the operator reads the
 * server's reason and can send the paste again.
 */
export function useSecretPasteMutation(
  sessionGeneratedKeysRef: RefObject<Set<string>>,
): SecretPaste {
  const api = useApi();
  const queryClient = useQueryClient();
  const [reply, setReply] = useState<ReloadConfigResult | null>(null);

  const secretEnv = useMutation({
    mutationFn: (body: Parameters<typeof api.setMcpSecretEnv>[0]) => api.setMcpSecretEnv(body),
    onSuccess: async (result, variables) => {
      setReply(result);
      // CONFIRM the paste against an AUTHORITATIVE re-read before anything else. The op's
      // response carries a COUNT, not the generated name, so the only way to learn the key
      // is the preserved manifest's leaf at the paste pointer — and it is the sole key the
      // save-time orphan sweep may ever delete. `query` raises when that read fails
      // (an invalidation would swallow the failure and leave the stale, pre-paste manifest
      // in the cache), retrying a 503 on the delay it names. Raising here fails the
      // mutation, which keeps the Save and paste doors shut over a draft that still carries
      // the pre-paste leaf and tells the operator so.
      const preserved = await queryClient.query({
        queryKey: preservedManifestKey,
        queryFn: ({ signal }) => api.getManifestPreserved(signal),
        staleTime: 0,
        retry: (failureCount, error) => failureCount < RELOAD_RETRIES && isUnavailable(error),
        retryDelay: (_attempt, error) =>
          (error instanceof ApiError && error.retryAfterSeconds !== undefined
            ? error.retryAfterSeconds
            : DEFAULT_RETRY_SECONDS) * 1000,
      });
      const generatedKey =
        parseEnvMarker(resolveManifestPointer(preserved, variables.manifest_pointer))?.key ?? null;
      if (generatedKey === null) {
        throw new Error(
          'The secret was stored, but the manifest read back does not carry its reference. ' +
            'Reload the page to continue from the configuration the server holds.',
        );
      }
      sessionGeneratedKeysRef.current.add(generatedKey);
      await queryClient.invalidateQueries({ queryKey: envConfigKey });
      await queryClient.invalidateQueries({ queryKey: manifestKey });
      await queryClient.invalidateQueries({ queryKey: mcpStatusKey });
    },
  });

  // The reply is held from the moment the op answers, so a failure with no reply is the op's
  // own; a failure after it (the confirmation read) leaves a stored secret unconfirmed.
  const refusedBeforeWriting =
    secretEnv.isError && reply === null && isRefusedBeforeWriting(api, secretEnv.error);
  const secretStoreBlockedReason = secretEnv.isPending
    ? 'Storing the previous secret'
    : secretEnv.isError && !refusedBeforeWriting
      ? 'A stored secret could not be confirmed — reload the page'
      : undefined;

  const onPasteSecret = (manifestPointer: string, keyHint: string, secret: string): void => {
    setReply(null);
    secretEnv.mutate({ value: secret, key_hint: keyHint, manifest_pointer: manifestPointer });
  };

  return {
    onPasteSecret,
    secretStoreBlockedReason,
    isPending: secretEnv.isPending,
    isError: secretEnv.isError,
    error: secretEnv.error,
    reply,
  };
}

const MANIFEST_WRITE = 'manifest';

/** The reply of one write a save made: the manifest's, or one swept key's env delete. */
export interface McpSaveReply {
  /** The write's name, as the heading of its recycle roll reads it. */
  readonly write: string;
  readonly result: ReloadConfigResult;
}

/**
 * The manifest save with its orphan cleanup: MANIFEST-FIRST, so the marker is dropped
 * from the manifest before its generated env key is deleted (the window can only ever
 * hold an inert orphan key, never a dangling `!ENV`). A save moves both manifest views
 * (and the env config only when a generated key was swept), so it re-reads each. Each write
 * reloads the fleet and can run a recycle roll, so `replies` holds every reply of the latest
 * save, those of the writes that landed before one failed among them, and `latestWrite` names
 * the write the save reached last: the one that failed, when the save fails. `reset` clears
 * the replies with the rest of the save's state.
 */
export function useMcpSaveMutation() {
  const api = useApi();
  const queryClient = useQueryClient();
  const [replies, setReplies] = useState<readonly McpSaveReply[]>([]);
  const [latestWrite, setLatestWrite] = useState(MANIFEST_WRITE);
  const mutation = useMutation({
    mutationFn: async ({ mcp, orphanedKeys }: { mcp: unknown[]; orphanedKeys: string[] }) => {
      setLatestWrite(MANIFEST_WRITE);
      const result = await api.setMcpConfig(mcp);
      setReplies([{ write: MANIFEST_WRITE, result }]);
      for (const key of orphanedKeys) {
        const write = `env key ${key}`;
        setLatestWrite(write);
        // The delete rides the env editor's blank-value path.
        const swept = await api.setEnvConfig({ env: { [key]: '' } });
        setReplies((current) => [...current, { write, result: swept }]);
      }
      return result;
    },
    onMutate: () => {
      setReplies([]);
    },
    onSuccess: async (_result, { orphanedKeys }) => {
      await queryClient.invalidateQueries({ queryKey: preservedManifestKey });
      await queryClient.invalidateQueries({ queryKey: manifestKey });
      await queryClient.invalidateQueries({ queryKey: mcpStatusKey });
      if (orphanedKeys.length > 0) {
        await queryClient.invalidateQueries({ queryKey: envConfigKey });
      }
    },
  });
  const reset = (): void => {
    mutation.reset();
    setReplies([]);
  };
  return { ...mutation, replies, latestWrite, reset };
}

export interface ConfigDraft {
  readonly view: ConfigView;
  readonly servers: DraftEntries;
  /** The entries of `servers`, as a save sends them. */
  readonly entries: unknown[];
  readonly text: string;
  readonly setText: (text: string) => void;
  readonly parseError: string | undefined;
  readonly setParseError: (error: string | undefined) => void;
  readonly confirmTarget: ConfigView | null;
  readonly setConfirmTarget: (target: ConfigView | null) => void;
  readonly conflict: boolean;
  readonly dirty: boolean;
  readonly baseline: string;
  readonly loadServerVersion: () => void;
  readonly requestView: (next: ConfigView) => void;
  readonly switchTo: (next: ConfigView) => void;
}

/**
 * Tells this editor's own save from another's change: a server move is its own only as the first
 * one since the press of the save that sent `sent`, and only to exactly that. A later move to the
 * same entries is somebody else's. The answer is asked once per move, as it is met.
 */
function useOwnMove(sent: readonly unknown[] | undefined): (moved: string) => boolean {
  const [met, setMet] = useState(sent);
  return (moved) => {
    setMet(sent);
    return sent !== met && moved === JSON.stringify(sent);
  };
}

/**
 * The two-view working-list draft. The FORM view drives `servers`; the JSON view
 * drives `text`; a view switch converts one into the other so neither goes stale. A
 * server-side move (a save that normalizes the config, or a background refetch) is
 * ADOPTED only when it is safe — the draft carries no unsaved edits, or already equals
 * the new server config; a move landing under differing unsaved edits keeps the draft, and
 * is a CONFLICT it surfaces unless the move is this editor's own save, which sent
 * `sentEntries`.
 */
export function useConfigDraftState(
  initialEntries: readonly Record<string, unknown>[],
  sentEntries: readonly unknown[] | undefined,
): ConfigDraft {
  const baseline = JSON.stringify(initialEntries);
  const [view, setView] = useState<ConfigView>('form');
  const servers = useDraftEntries(initialEntries);
  const entries = servers.items.map((item) => item.entry);
  const [text, setText] = useState(() => JSON.stringify(initialEntries, null, 2));
  const [parseError, setParseError] = useState<string | undefined>(undefined);
  const [confirmTarget, setConfirmTarget] = useState<ConfigView | null>(null);
  const [conflict, setConflict] = useState(false);

  // The signature of the current working list in whichever view is active, comparable
  // to `baseline`/`seededFrom`. An unparseable JSON buffer is its own signature so it
  // counts as diverged, never as a silent match.
  const draftSignature = ((): string => {
    if (view === 'form') return JSON.stringify(entries);
    const parsed = parseEntries(text);
    return 'error' in parsed ? `error:${text}` : JSON.stringify(parsed.entries);
  })();

  const seedText = (): void => {
    setText(JSON.stringify(initialEntries, null, 2));
    setParseError(undefined);
    setConflict(false);
  };
  const loadServerVersion = (): void => {
    servers.replace(initialEntries);
    seedText();
  };

  // The buffers are re-seeded when the server config MOVES during render (React's
  // adjust-state-on-prop-change pattern) rather than by remounting on a `key`: this
  // editor is what writes the config, so a remount keyed on it would tear the editor
  // down the instant its own save lands, dropping the keyboard caret and the "Saved"
  // badge/fleet report. Re-seeding leaves the operator in the view they chose.
  const [seededFrom, setSeededFrom] = useState(baseline);
  const isOwnMove = useOwnMove(sentEntries);
  if (seededFrom !== baseline) {
    const adopt = draftSignature === seededFrom || draftSignature === baseline;
    const own = isOwnMove(baseline);
    setSeededFrom(baseline);
    if (adopt) {
      servers.follow(initialEntries);
      seedText();
    } else setConflict(!own);
  }

  const dirty = draftSignature !== baseline;

  // Perform the actual switch, converting the working list across. A JSON→form switch
  // with an unparseable buffer stays in JSON and raises loudly rather than dropping the
  // edit.
  const switchTo = (next: ConfigView): void => {
    if (next === 'json') {
      setText(JSON.stringify(entries, null, 2));
      setParseError(undefined);
      setView('json');
      return;
    }
    const parsed = parseEntries(text);
    if ('error' in parsed) {
      setParseError(parsed.error);
      return;
    }
    servers.replace(parsed.entries);
    setParseError(undefined);
    setView('form');
  };

  const requestView = (next: ConfigView): void => {
    if (next === view) return;
    if (dirty) {
      setConfirmTarget(next);
      return;
    }
    switchTo(next);
  };

  return {
    view,
    servers,
    entries,
    text,
    setText,
    parseError,
    setParseError,
    confirmTarget,
    setConfirmTarget,
    conflict,
    dirty,
    baseline,
    loadServerVersion,
    requestView,
    switchTo,
  };
}

export interface McpConfigDraft extends ConfigDraft {
  readonly canSave: boolean;
  readonly onPasteSecret: SecretPaste['onPasteSecret'];
  readonly secretStoreBlockedReason: string | undefined;
  readonly secretEnvPending: boolean;
  readonly secretEnvError: boolean;
  readonly secretEnvErrorObj: unknown;
  readonly secretEnvReply: SecretPaste['reply'];
  readonly save: ReturnType<typeof useMcpSaveMutation>;
  readonly onSave: () => void;
}

/**
 * The composed editor draft the config editor consumes: the working-list state, the
 * secret paste, the save mutation, the dirty-guard registration, and the save handler
 * that computes the session-generated orphan keys this save strands (a key referenced
 * before but not after AND generated by this editor's own paste — never a picked,
 * pre-existing, or another-session key).
 */
export function useMcpConfigDraft({
  initialEntries,
}: {
  readonly initialEntries: readonly Record<string, unknown>[];
}): McpConfigDraft {
  const canSave = useCanWrite(apiRoutes.post_api_mcp_config.path, 'POST');
  // The exact env keys THIS editor generated through its own pastes — the sole set the
  // save-time orphan sweep may delete.
  const sessionGeneratedKeysRef = useRef<Set<string>>(new Set());
  const paste = useSecretPasteMutation(sessionGeneratedKeysRef);
  const save = useMcpSaveMutation();
  // A refused save moved nothing; one that failed after its manifest write did.
  const refused = save.isError && save.replies.length === 0;
  const draft = useConfigDraftState(initialEntries, refused ? undefined : save.variables?.mcp);

  useRegisterDirty(draft.dirty);

  const orphanedKeysOf = (next: unknown[]): string[] => {
    const before = collectEnvRefs(initialEntries);
    const after = collectEnvRefs(next);
    return [...before].filter((key) => !after.has(key) && sessionGeneratedKeysRef.current.has(key));
  };

  const onSave = (): void => {
    // A submit starts with no verdict of an earlier save.
    save.reset();
    if (draft.view === 'json') {
      const parsed = parseEntries(draft.text);
      if ('error' in parsed) {
        draft.setParseError(parsed.error);
        return;
      }
      draft.setParseError(undefined);
      save.mutate({ mcp: parsed.entries, orphanedKeys: orphanedKeysOf(parsed.entries) });
      return;
    }
    save.mutate({ mcp: draft.entries, orphanedKeys: orphanedKeysOf(draft.entries) });
  };

  return {
    ...draft,
    canSave,
    onPasteSecret: paste.onPasteSecret,
    secretStoreBlockedReason: paste.secretStoreBlockedReason,
    secretEnvPending: paste.isPending,
    secretEnvError: paste.isError,
    secretEnvErrorObj: paste.error,
    secretEnvReply: paste.reply,
    save,
    onSave,
  };
}
