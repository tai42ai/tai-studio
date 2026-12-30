/**
 * The MCP config editor's state machine, as hooks: the two-view working-list draft
 * (form ⇄ JSON), the combined secret-paste op, the manifest save with its
 * session-generated orphan-key sweep, and the composed hook the editor consumes.
 */
import {
  ApiError,
  apiRoutes,
  isRefusedBeforeWriting,
  type ReloadConfigResult,
} from '@tai42/api-client';
import {
  collectEnvRefs,
  envConfigKey,
  mcpEnvRefsKey,
  mcpStatusKey,
  parseEnvMarker,
  preservedManifestKey,
  useApi,
  useCanWrite,
  useRegisterDirty,
} from '@tai42/studio-sdk';
import { hashKey, useMutation, useQueryClient } from '@tanstack/react-query';
import type { RefObject } from 'react';
import { useRef, useState } from 'react';

import { manifestKey } from '../keys';
import { parseEntries } from './mcp-config-parse';
import { type DraftEntries, useDraftEntries } from './mcp-draft-entries';
import { leafAt } from './mcp-env-markers';
import { usePasteJoin } from './mcp-paste-join';

export type ConfigView = 'form' | 'json';

/** The entries as one text, equal for equal entries whatever order their keys stand in. */
const signatureOf = (entries: readonly unknown[]): string => hashKey(entries);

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
 * it is recorded here among the keys the save-time orphan sweep may delete. While the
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
      // is the preserved manifest's leaf at the paste pointer. `query` raises when that read fails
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
        parseEnvMarker(leafAt(preserved, variables.manifest_pointer.split('/')))?.key ?? null;
      if (generatedKey === null) {
        throw new Error(
          'The secret was stored, but the manifest read back does not carry its reference. ' +
            'Reload the page to continue from the configuration the server holds.',
        );
      }
      sessionGeneratedKeysRef.current.add(generatedKey);
      await queryClient.invalidateQueries({ queryKey: envConfigKey });
      await queryClient.invalidateQueries({ queryKey: manifestKey });
      await queryClient.invalidateQueries({ queryKey: mcpEnvRefsKey });
      await queryClient.invalidateQueries({ queryKey: mcpStatusKey });
    },
  });

  // The reply is held from the moment the op answers, so a failure with no reply is the op's
  // own; a failure after it (the confirmation read) leaves a stored secret unconfirmed.
  const refusedBeforeWriting =
    secretEnv.isError && reply === null && isRefusedBeforeWriting(secretEnv.error);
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
 * hold an inert orphan key, never a dangling `!ENV`). A key leaves
 * `sessionGeneratedKeysRef` once its delete landed, so the next save sends a refused one
 * again. A save moves both manifest views and the marker refs (and the env config only when
 * a generated key was swept), so it re-reads each. Each write
 * reloads the fleet and can run a recycle roll, so `replies` holds every reply of the latest
 * save, those of the writes that landed before one failed among them, and `latestWrite` names
 * the write the save reached last: the one that failed, when the save fails. `reset` clears
 * the replies with the rest of the save's state.
 */
export function useMcpSaveMutation(sessionGeneratedKeysRef: RefObject<Set<string>>) {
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
        sessionGeneratedKeysRef.current.delete(key);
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
      await queryClient.invalidateQueries({ queryKey: mcpEnvRefsKey });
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
  readonly loadServerVersion: () => void;
  /** Hold the leaf a paste is about to replace, by the paste's manifest pointer. */
  readonly aimPaste: (manifestPointer: string) => void;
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
    return sent !== met && sent !== undefined && moved === signatureOf(sent);
  };
}

/** The JSON view's buffer and the reason its text was last refused. */
function useJsonText(initialEntries: readonly unknown[]) {
  const [text, setText] = useState(() => JSON.stringify(initialEntries, null, 2));
  const [parseError, setParseError] = useState<string | undefined>(undefined);
  const seed = (entries: readonly unknown[]): void => {
    setText(JSON.stringify(entries, null, 2));
    setParseError(undefined);
  };
  /** An unparseable buffer is its own signature, so it counts as diverged, never as a
   *  silent match. */
  const signature = (): string => {
    const parsed = parseEntries(text);
    return 'error' in parsed ? `error:${text}` : signatureOf(parsed.entries);
  };
  return { text, setText, parseError, setParseError, seed, signature };
}

/**
 * The two-view working-list draft. The FORM view drives `servers`; the JSON view
 * drives `text`; a view switch converts one into the other so neither goes stale. A
 * server-side move (a save that normalizes the config, or a background refetch) is
 * ADOPTED only when it is safe — the draft carries no unsaved edits, or already equals
 * the new server config; a move landing under differing unsaved edits keeps the draft, and
 * is a CONFLICT it surfaces unless the move is this editor's own save, which sent
 * `sentEntries`, or its own paste. The reference a paste stored joins the kept draft of the
 * form, where the draft still holds the leaf it replaced; `pasteFailed` says that the last
 * paste stored none.
 */
export function useConfigDraftState(
  initialEntries: readonly Record<string, unknown>[],
  sentEntries: readonly unknown[] | undefined,
  pasteFailed: boolean,
): ConfigDraft {
  const baseline = signatureOf(initialEntries);
  const [view, setView] = useState<ConfigView>('form');
  const servers = useDraftEntries(initialEntries);
  const entries = servers.items.map((item) => item.entry);
  const json = useJsonText(initialEntries);
  const [confirmTarget, setConfirmTarget] = useState<ConfigView | null>(null);
  const [conflict, setConflict] = useState(false);

  // The signature of the current working list in whichever view is active, comparable
  // to `baseline`.
  const draftSignature = view === 'form' ? signatureOf(entries) : json.signature();

  const seedText = (): void => {
    json.seed(initialEntries);
    setConflict(false);
  };
  const loadServerVersion = (): void => {
    servers.replace(initialEntries, initialEntries);
    seedText();
  };

  // The buffers are re-seeded when the server config MOVES during render (React's
  // adjust-state-on-prop-change pattern) rather than by remounting on a `key`: this
  // editor is what writes the config, so a remount keyed on it would tear the editor
  // down the instant its own save lands, dropping the keyboard caret and the "Saved"
  // badge/fleet report. Re-seeding leaves the operator in the view they chose.
  const [seededFrom, setSeededFrom] = useState(initialEntries);
  const isOwnMove = useOwnMove(sentEntries);
  const paste = usePasteJoin(servers);
  if (seededFrom !== initialEntries && signatureOf(seededFrom) !== baseline) {
    const adopt = draftSignature === signatureOf(seededFrom) || draftSignature === baseline;
    const own = isOwnMove(baseline);
    setSeededFrom(initialEntries);
    const joined = pasteFailed ? null : paste.join(seededFrom, initialEntries);
    if (adopt) {
      servers.follow(initialEntries);
      seedText();
    } else if (view !== 'form' || joined === null || signatureOf(joined) !== baseline) {
      setConflict(!own);
    }
  }

  const dirty = draftSignature !== baseline;

  // Perform the actual switch, converting the working list across. A JSON→form switch
  // with an unparseable buffer stays in JSON and raises loudly rather than dropping the
  // edit.
  const switchTo = (next: ConfigView): void => {
    if (next === 'json') {
      json.seed(entries);
      setView('json');
      return;
    }
    const parsed = parseEntries(json.text);
    if ('error' in parsed) {
      json.setParseError(parsed.error);
      return;
    }
    servers.replace(parsed.entries, initialEntries);
    json.setParseError(undefined);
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
    text: json.text,
    setText: json.setText,
    parseError: json.parseError,
    setParseError: json.setParseError,
    confirmTarget,
    setConfirmTarget,
    conflict,
    dirty,
    loadServerVersion,
    aimPaste: paste.aim,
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
 * that computes the orphan keys this save sweeps: the keys this editor's own pastes
 * generated that the entries sent name nowhere — never a picked, pre-existing, or
 * another-session key.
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
  const save = useMcpSaveMutation(sessionGeneratedKeysRef);
  // Only a manifest write refused before it wrote moved nothing.
  const refused = save.isError && save.replies.length === 0 && isRefusedBeforeWriting(save.error);
  const draft = useConfigDraftState(
    initialEntries,
    refused ? undefined : save.variables?.mcp,
    paste.isError,
  );

  useRegisterDirty(draft.dirty);

  const orphanedKeysOf = (next: unknown[]): string[] => {
    const named = collectEnvRefs(next);
    return [...sessionGeneratedKeysRef.current].filter((key) => !named.has(key));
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
    onPasteSecret: (manifestPointer, keyHint, secret) => {
      draft.aimPaste(manifestPointer);
      paste.onPasteSecret(manifestPointer, keyHint, secret);
    },
    secretStoreBlockedReason: paste.secretStoreBlockedReason,
    secretEnvPending: paste.isPending,
    secretEnvError: paste.isError,
    secretEnvErrorObj: paste.error,
    secretEnvReply: paste.reply,
    save,
    onSave,
  };
}
