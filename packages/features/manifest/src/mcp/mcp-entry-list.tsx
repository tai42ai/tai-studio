/** The form-view list of MCP entries: installed entries render read-only,
 *  hand-authored entries editable, plus the Add server affordance. A session that may not
 *  save the config reads every entry and is offered no act on one. */
import type { Extension, McpEnvRef } from '@tai42/api-client';
import type { JsonSchema } from '@tai42/studio-sdk';
import {
  Button,
  defaultValueForSchema,
  EmptyState,
  NoFiniteValueError,
  useFocusAfterRemove,
} from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

import { STRIPPED_FIELDS, stripSchemaFields } from './mcp-config-parse';
import type { DraftEntries, DraftEntry } from './mcp-draft-entries';
import { EditableEntryCard, InstalledEntryCard, ReadOnlyEntryCard } from './mcp-entry-cards';
import { type InstalledItems, installedRefOf } from './mcp-installed-items';
import type { McpStatusRead } from './mcp-server-tools';

export function EntryList({
  schema,
  servers,
  status,
  extensions,
  extensionsError,
  availableSecretKeys,
  keyPickingAvailable,
  dirty,
  secretStoreBlockedReason,
  installedItems,
  refsByTitle,
  canSave,
  onPasteSecret,
}: {
  readonly schema: JsonSchema;
  readonly servers: DraftEntries;
  readonly status: McpStatusRead;
  readonly extensions: readonly Extension[];
  readonly extensionsError: string | undefined;
  readonly availableSecretKeys: readonly string[];
  readonly keyPickingAvailable: boolean;
  readonly dirty: boolean;
  readonly secretStoreBlockedReason: string | undefined;
  // item name → the installed items of that name, for installer-written entries.
  readonly installedItems: InstalledItems;
  // title → its `!ENV` marker refs, keyed off the SAVED manifest's entry titles.
  readonly refsByTitle: ReadonlyMap<string, readonly McpEnvRef[]>;
  /** Whether the session may save the config: without it every entry is read-only. */
  readonly canSave: boolean;
  readonly onPasteSecret: (manifestPointer: string, keyHint: string, secret: string) => void;
}): ReactNode {
  const formSchema = stripSchemaFields(schema, STRIPPED_FIELDS);
  // The marker checklist and the install reflect SAVED server state, so both are told by
  // the saved title: an index drifts as the working list is reordered, and a typed title
  // can pass through another server's.
  const refsFor = ({ savedTitle }: DraftEntry): readonly McpEnvRef[] =>
    savedTitle === undefined ? [] : (refsByTitle.get(savedTitle) ?? []);
  const installedRefFor = ({ savedTitle }: DraftEntry): string | undefined =>
    savedTitle === undefined ? undefined : installedRefOf(installedItems, savedTitle);
  // A read-only card's Remove is disabled, so it cannot take the focus.
  const editableIds = servers.items
    .filter((item) => installedRefFor(item) === undefined)
    .map(({ id }) => id);
  const { addRef, removeRef, removed } = useFocusAfterRemove(editableIds);
  // An entry schema that admits no finite value has no entry to add: Add server says
  // so under the button, for as long as that schema is the one in use. Any other error
  // propagates.
  const [addFailure, setAddFailure] = useState<{ schema: JsonSchema; message: string }>();
  const addEntry = (): void => {
    let seeded: unknown;
    try {
      seeded = defaultValueForSchema(formSchema);
    } catch (error) {
      if (!(error instanceof NoFiniteValueError)) throw error;
      console.error('A server cannot be added', error);
      setAddFailure({ schema, message: `A server cannot be added: ${error.message}` });
      return;
    }
    setAddFailure(undefined);
    servers.add(seeded);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-3)' }}>
      {servers.items.length === 0 ? (
        <EmptyState
          title="No MCP servers configured"
          description={canSave ? 'Add a server, fill in its details, then save.' : undefined}
        />
      ) : null}
      {servers.items.map((item, index) => {
        const { id, entry } = item;
        const refs = refsFor(item);
        // A saved title matching an installed mcp-server item name IS that install
        // (the installer refuses title collisions): render it read-only so hand
        // edits cannot clobber an entry the installer owns.
        const installedRef = installedRefFor(item);
        if (installedRef !== undefined) {
          return (
            <InstalledEntryCard
              key={id}
              entry={entry}
              index={index}
              installedRef={installedRef}
              refs={refs}
              canSave={canSave}
            />
          );
        }
        if (!canSave) {
          return <ReadOnlyEntryCard key={id} entry={entry} index={index} refs={refs} />;
        }
        return (
          <EditableEntryCard
            key={id}
            entry={entry}
            index={index}
            formSchema={formSchema}
            status={status}
            extensions={extensions}
            extensionsError={extensionsError}
            availableSecretKeys={availableSecretKeys}
            keyPickingAvailable={keyPickingAvailable}
            dirty={dirty}
            secretStoreBlockedReason={secretStoreBlockedReason}
            refs={refs}
            onPasteSecret={onPasteSecret}
            onChange={(next) => {
              servers.change(id, next);
            }}
            onRemove={() => {
              removed(editableIds.indexOf(id));
              servers.remove(id);
            }}
            removeRef={removeRef(id)}
          />
        );
      })}
      {canSave ? (
        <div>
          <Button ref={addRef} type="button" variant="secondary" onClick={addEntry}>
            Add server
          </Button>
          {addFailure?.schema === schema ? (
            <p role="alert" className="tai-field-error">
              {addFailure.message}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
