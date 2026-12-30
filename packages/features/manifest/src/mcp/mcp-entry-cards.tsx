/**
 * The per-entry cards of the MCP config form view: marketplace-installed entries render
 * READ-ONLY with their provenance; a hand-authored entry is editable (transport config +
 * include/exclude composer + masked secret fields for its `env` map), or read whole by a
 * session that may not save the config. An entry that uses a connector names it.
 */
import { apiRoutes, type Extension, type McpEnvRef } from '@tai42/api-client';
import type { JsonSchema, RecordEntryContext, RecordEntryRenderer } from '@tai42/studio-sdk';
import {
  AppLink,
  Badge,
  Button,
  Card,
  Field,
  formatEnvMarker,
  JsonTree,
  OutsideAccessNote,
  parseEnvMarker,
  RecordEntryRendererContext,
  SchemaForm,
  SecretRefField,
  useCanWrite,
} from '@tai42/studio-sdk';
import { hashKey } from '@tanstack/react-query';
import type { ReactNode, Ref } from 'react';

import { asRecord, connectorRefOf, stringArray } from './mcp-config-parse';
import { isEnvEntry } from './mcp-env-markers';
import { type McpStatusRead, useServerTools } from './mcp-server-tools';
import { ToolListEditor } from './mcp-tool-list-editor';
import { UsesConnector } from './uses-connector';

/** Whether an `env`-map value is there: an entry just added holds the empty text. */
const isSet = (value: unknown): boolean => value !== undefined && value !== null && value !== '';

/**
 * The masked secret field for one `env`-map entry: it maps a `key` reference to the
 * `!ENV ${KEY}` leaf, says that any other value is set without showing it, and maps a
 * pasted secret to the combined env+manifest op targeted at this entry's manifest pointer
 * (head `mcp`). Pasting a NEW secret is safe only when the editor index matches the saved
 * manifest (no unsaved edits) and the entry has a key of its own: it hints the generated
 * name and addresses the leaf. Referencing an existing key stays available.
 * A session that may not store a secret reads the referenced key's name alone: the
 * environment read behind the key picker is an administrator's as well.
 */
function McpSecretField({
  recordEntry,
  index,
  availableSecretKeys,
  keyPickingAvailable,
  dirty,
  secretStoreBlockedReason,
  onPasteSecret,
}: {
  readonly recordEntry: RecordEntryContext;
  readonly index: number;
  readonly availableSecretKeys: readonly string[];
  readonly keyPickingAvailable: boolean;
  readonly dirty: boolean;
  readonly secretStoreBlockedReason: string | undefined;
  readonly onPasteSecret: (manifestPointer: string, keyHint: string, secret: string) => void;
}): ReactNode {
  const { path, method } = apiRoutes.post_api_mcp_config_secret_env;
  const canStore = useCanWrite(path, method);
  const referenced = parseEnvMarker(recordEntry.value);
  const label = recordEntry.keyName === '' ? 'Secret value' : recordEntry.keyName;
  if (!canStore) {
    return (
      <Field label={label} group>
        {referenced !== null ? (
          <code style={{ fontFamily: 'var(--tai-font-mono)' }}>{referenced.key}</code>
        ) : isSet(recordEntry.value) ? (
          <span>Value set</span>
        ) : null}
        <OutsideAccessNote>
          Setting a secret is outside your access — it needs an administrator.
        </OutsideAccessNote>
      </Field>
    );
  }
  const pasteDisabledReason =
    secretStoreBlockedReason ??
    (dirty
      ? 'Save changes before adding a secret'
      : recordEntry.keyName.trim() === ''
        ? 'Name this variable before adding a secret'
        : recordEntry.duplicateKey
          ? 'Rename this duplicate variable before adding a secret'
          : undefined);
  const plain = isSet(recordEntry.value) ? ({ source: 'plain' } as const) : undefined;
  return (
    <SecretRefField
      value={referenced === null ? plain : { source: 'key', key: referenced.key }}
      availableKeys={availableSecretKeys}
      keyPickingAvailable={keyPickingAvailable}
      pasteDisabledReason={pasteDisabledReason}
      label={label}
      idPrefix={`mcp-secret-${String(index)}-${recordEntry.keyName}`}
      onChange={(ref) => {
        if (ref.source === 'key') {
          recordEntry.onChange(formatEnvMarker(ref.key, referenced?.default));
          return;
        }
        onPasteSecret(
          `mcp/${String(index)}/${recordEntry.mapPath.replaceAll('.', '/')}/${recordEntry.keyName}`,
          recordEntry.keyName,
          ref.secret,
        );
      }}
    />
  );
}

/**
 * The `!ENV` marker checklist for one MCP entry — NAMES and set/unset only, derived
 * ENTIRELY from `get_mcp_env_refs` (no env value is ever fetched or rendered). A ref
 * resolves (green) when the var is set OR carries a `:default`; a bare unset var is
 * drift (red) — the marker would not resolve. "Set" links to the environment editor,
 * the one door that reads and writes the values, where the session may write there. Renders for installer-written AND
 * hand-written marker-bearing entries alike (a platform surface, not an mcp-kind one).
 */
function EnvRefsChecklist({ refs }: { readonly refs: readonly McpEnvRef[] }): ReactNode {
  const { path, method } = apiRoutes.post_api_config_env;
  const canSetEnv = useCanWrite(path, method);
  if (refs.length === 0) return null;
  return (
    <div style={{ marginTop: 'var(--tai-space-3)' }}>
      <span
        style={{
          display: 'block',
          fontSize: 'var(--tai-text-sm)',
          fontWeight: 600,
          marginBottom: 'var(--tai-space-2)',
        }}
      >
        Environment
      </span>
      <ul className="tai-stack tai-stack-2" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {refs.map((ref) => {
          const resolves = ref.set || ref.has_default;
          const state = ref.set ? 'set' : ref.has_default ? 'default' : 'unset';
          return (
            <li
              key={ref.pointer}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--tai-space-2)',
                minWidth: 0,
              }}
            >
              <Badge variant={resolves ? 'success' : 'danger'}>{state}</Badge>
              <code style={{ fontFamily: 'var(--tai-font-mono)' }}>{ref.var}</code>
              {resolves ? null : (
                <span className="tai-status-warn" style={{ fontSize: 'var(--tai-text-sm)' }}>
                  the marker will not resolve
                </span>
              )}
              {canSetEnv ? (
                <AppLink to="settings" aria-label={`Set ${ref.var} in the environment editor`}>
                  Set
                </AppLink>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const READ_ONLY_CARD = { background: 'var(--tai-color-surface)' } as const;
const CARD_HEADER = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--tai-space-3)',
  marginBottom: 'var(--tai-space-2)',
} as const;
const TITLE_TEXT = { fontWeight: 600, fontFamily: 'var(--tai-font-mono)' } as const;
const NOTE_TEXT = {
  margin: 0,
  fontSize: 'var(--tai-text-sm)',
  color: 'var(--tai-color-text-muted)',
} as const;
const TOOL_BADGES = {
  display: 'flex',
  flexWrap: 'wrap' as const,
  gap: 'var(--tai-space-1)',
  marginTop: 'var(--tai-space-2)',
};

/** The title of an entry, falling back to its 1-based position. */
function entryTitle(record: Record<string, unknown>, index: number): string {
  const rawTitle = record.title;
  return typeof rawTitle === 'string' && rawTitle !== '' ? rawTitle : `Server ${String(index + 1)}`;
}

/** The line of an entry that uses a connector; nothing for any other. */
function ConnectorLine({ entry }: { readonly entry: unknown }): ReactNode {
  const managed = connectorRefOf(entry);
  return managed === null ? null : <UsesConnector managed={managed} />;
}

/** The header of a read-only card: the title, the badge of an entry an install wrote, and,
 *  for a session that may save the config, a disabled Remove. */
function ReadOnlyEntryHeader({
  title,
  badge,
  index,
  canSave,
}: {
  readonly title: string;
  readonly badge?: string;
  readonly index: number;
  readonly canSave: boolean;
}): ReactNode {
  return (
    <div style={CARD_HEADER}>
      <span style={TITLE_TEXT}>{title}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--tai-space-2)' }}>
        {badge === undefined ? null : <Badge variant="primary">{badge}</Badge>}
        {canSave ? (
          <Button
            type="button"
            variant="ghost"
            disabled
            aria-label={`Remove server ${String(index + 1)}`}
          >
            Remove
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** The included-tool badges of a read-only entry, or nothing when it binds none. */
function IncludeBadges({ include }: { readonly include: readonly string[] }): ReactNode {
  if (include.length === 0) return null;
  return (
    <div style={TOOL_BADGES}>
      {include.map((tool) => (
        <Badge key={tool} variant="neutral">
          {tool}
        </Badge>
      ))}
    </div>
  );
}

/**
 * A marketplace-installed MCP entry, rendered READ-ONLY. Its `title` matches an installed
 * mcp-server item name (the installer refuses title collisions, so a match IS that
 * install), so edit + delete are disabled — uninstalling the plugin is the only way to
 * remove it.
 */
export function InstalledEntryCard({
  entry,
  index,
  installedRef,
  refs,
  canSave,
}: {
  readonly entry: unknown;
  readonly index: number;
  readonly installedRef: string;
  readonly refs: readonly McpEnvRef[];
  readonly canSave: boolean;
}): ReactNode {
  const record = asRecord(entry);
  return (
    <Card style={READ_ONLY_CARD}>
      <ReadOnlyEntryHeader
        title={entryTitle(record, index)}
        badge="Installed"
        index={index}
        canSave={canSave}
      />
      <p role="note" style={NOTE_TEXT}>
        Installed from {installedRef} — uninstall to remove
      </p>
      <ConnectorLine entry={entry} />
      <IncludeBadges include={stringArray(record.include)} />
      <EnvRefsChecklist refs={refs} />
    </Card>
  );
}

/** A hand-authored MCP entry for a session that may not save the config: its whole entry. */
export function ReadOnlyEntryCard({
  entry,
  index,
  refs,
}: {
  readonly entry: unknown;
  readonly index: number;
  readonly refs: readonly McpEnvRef[];
}): ReactNode {
  const title = entryTitle(asRecord(entry), index);
  return (
    <Card style={READ_ONLY_CARD}>
      <ReadOnlyEntryHeader title={title} index={index} canSave={false} />
      <ConnectorLine entry={entry} />
      <JsonTree data={entry} label={`Configuration of ${title}`} />
      <EnvRefsChecklist refs={refs} />
    </Card>
  );
}

/** The extension combos of `tool` in the entry's `extensions` map; one written flat is one combo. */
function combosOf(record: Record<string, unknown>, tool: string): readonly unknown[] {
  const held = asRecord(record.extensions)[tool];
  if (!Array.isArray(held) || held.length === 0) return [];
  return held.every((combo) => Array.isArray(combo)) ? held : [held];
}

/** Whether `tool` carries `combo` among its extension combos. */
function holdsCombo(
  record: Record<string, unknown>,
  tool: string,
  combo: readonly string[],
): boolean {
  return combosOf(record, tool).some((held) => hashKey([held]) === hashKey([combo]));
}

/** The entry with `tool` included and `combo` among its extension combos: each written
 *  where it is missing, neither twice. */
function withStackedTool(
  record: Record<string, unknown>,
  tool: string,
  combo: readonly string[],
): Record<string, unknown> {
  const listed = stringArray(record.include);
  const include = listed.includes(tool) ? listed : [...listed, tool];
  if (holdsCombo(record, tool, combo)) return { ...record, include };
  return {
    ...record,
    include,
    extensions: {
      ...asRecord(record.extensions),
      [tool]: [...combosOf(record, tool), combo],
    },
  };
}

/** The entry with `include` as its included tools: a tool that leaves the list takes its
 *  extension combos with it, and a map that empties leaves the entry. */
function withIncludedTools(
  record: Record<string, unknown>,
  include: readonly string[],
): Record<string, unknown> {
  const { extensions, ...rest } = record;
  const combos = asRecord(extensions);
  const removed = stringArray(record.include).filter(
    (tool) => !include.includes(tool) && Object.hasOwn(combos, tool),
  );
  if (removed.length === 0) return { ...record, include };
  const kept = Object.entries(combos).filter(([tool]) => !removed.includes(tool));
  return kept.length === 0
    ? { ...rest, include }
    : { ...rest, include, extensions: Object.fromEntries(kept) };
}

/** An editable, hand-authored MCP entry: transport config + include/exclude composer. */
export function EditableEntryCard({
  entry,
  index,
  formSchema,
  status,
  extensions,
  extensionsError,
  availableSecretKeys,
  keyPickingAvailable,
  dirty,
  secretStoreBlockedReason,
  refs,
  onPasteSecret,
  onChange,
  onRemove,
  removeRef,
}: {
  readonly entry: unknown;
  readonly index: number;
  readonly formSchema: JsonSchema;
  readonly status: McpStatusRead;
  readonly extensions: readonly Extension[];
  readonly extensionsError: string | undefined;
  readonly availableSecretKeys: readonly string[];
  readonly keyPickingAvailable: boolean;
  readonly dirty: boolean;
  readonly secretStoreBlockedReason: string | undefined;
  readonly refs: readonly McpEnvRef[];
  readonly onPasteSecret: (manifestPointer: string, keyHint: string, secret: string) => void;
  readonly onChange: (next: unknown) => void;
  readonly onRemove: () => void;
  readonly removeRef: Ref<HTMLButtonElement>;
}): ReactNode {
  const record = asRecord(entry);
  const serverTools = useServerTools(
    status,
    typeof record.title === 'string' ? record.title : undefined,
  );

  // The value renderer the schema-form consults for every `record` entry. Only the
  // MCP entry's `env` map is secret-bearing: those entries mount the masked
  // SecretRefField; every other map keeps the built-in value editor.
  const renderRecordEntry: RecordEntryRenderer = (recordEntry) =>
    isEnvEntry(recordEntry) ? (
      <McpSecretField
        recordEntry={recordEntry}
        index={index}
        availableSecretKeys={availableSecretKeys}
        keyPickingAvailable={keyPickingAvailable}
        dirty={dirty}
        secretStoreBlockedReason={secretStoreBlockedReason}
        onPasteSecret={onPasteSecret}
      />
    ) : (
      recordEntry.defaultField
    );

  return (
    <Card style={READ_ONLY_CARD}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 'var(--tai-space-3)',
        }}
      >
        <span style={{ fontWeight: 600 }}>Server {String(index + 1)}</span>
        <Button
          ref={removeRef}
          type="button"
          variant="ghost"
          aria-label={`Remove server ${String(index + 1)}`}
          onClick={onRemove}
        >
          Remove
        </Button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}>
        <ConnectorLine entry={entry} />
        {/* The transport config (title/config/extensions) rides the generic form; the
            unknown-to-the-form `include`/`exclude`/`managed` keys are preserved by
            ObjectFields' merge and edited through the dedicated surfaces below. The
            renderer mounts SecretRefField for the `env` map's entries. */}
        <RecordEntryRendererContext.Provider value={renderRecordEntry}>
          <SchemaForm
            schema={formSchema}
            value={entry}
            onChange={onChange}
            idPrefix={`mcp-entry-${String(index)}`}
          />
        </RecordEntryRendererContext.Provider>
        <ToolListEditor
          legend="Included tools"
          description="Bind only these tools from this server. An empty list binds every tool that is not excluded. Optionally stack extensions onto a tool."
          composer={{
            extensions,
            error: extensionsError,
            holds: (tool, combo) => holdsCombo(record, tool, combo),
            onStack: (tool, combo) => {
              onChange(withStackedTool(record, tool, combo));
            },
          }}
          values={stringArray(record.include)}
          serverTools={serverTools}
          list="include"
          idPrefix={`mcp-entry-${String(index)}-include`}
          onChange={(next) => {
            onChange(withIncludedTools(record, next));
          }}
        />
        <ToolListEditor
          legend="Excluded tools"
          description="Suppress these tools from this server."
          values={stringArray(record.exclude)}
          serverTools={serverTools}
          list="exclude"
          idPrefix={`mcp-entry-${String(index)}-exclude`}
          onChange={(next) => {
            onChange({ ...record, exclude: next });
          }}
        />
        {/* Any `!ENV` markers this hand-written entry carries get the same names-only
            checklist the installed entries render (a platform surface). */}
        <EnvRefsChecklist refs={refs} />
      </div>
    </Card>
  );
}
