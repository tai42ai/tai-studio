/**
 * A connection's own settings, for its owner: a form of what its connector lets one of its
 * connections set for itself, saved whole, read-only where the owner's access does not reach
 * the save. A field nothing is filled in, or a list the person emptied, is not sent: it is the
 * installation's. A list stored with no item, or set to none by unticking its "Not set", takes
 * nothing, and is sent as it is. How the save ends is the caller's line.
 */
import { apiRoutes, type ConnectionView, type ListedConnector } from '@tai42/api-client';
import {
  type ActEnd,
  Button,
  checkFormAnswer,
  coversOwnerAct,
  FormReadyScope,
  type JsonSchema,
  OutsideAccessNote,
  SchemaForm,
  type SchemaFormErrors,
  settingsSchemaOf,
  useCapabilities,
  useFormReadiness,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';
import { useState } from 'react';

import { type ConnectionActFailure, useSettingsAct } from './use-connection-acts';

const SETTINGS_ROUTE = apiRoutes.put_api_connections_connection_id_settings;

/** The schema of what a connection of `connector` may set for itself, `null` where that is nothing. */
export function connectionSettingsSchema(connector: ListedConnector): JsonSchema | null {
  return 'connection_settings_schema' in connector
    ? settingsSchemaOf(connector.connection_settings_schema)
    : null;
}

/** `next` without the lists that lost their last item since `shown`; any other with no item stays. */
function withoutEmptied(next: unknown, shown: unknown): unknown {
  if (!isRecord(next)) return next;
  const before = isRecord(shown) ? shown : {};
  return Object.fromEntries(
    Object.entries(next)
      .filter(([name, held]) => !isEmptyList(held) || !hasItems(before[name]))
      .map(([name, held]) => [name, withoutEmptied(held, before[name])]),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isEmptyList(value: unknown): boolean {
  return Array.isArray(value) && value.length === 0;
}

function hasItems(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0;
}

export function ConnectionSettings({
  connection,
  schema,
  onStarted,
  end,
}: {
  readonly connection: ConnectionView;
  readonly schema: JsonSchema;
  /** A save began: the line that stands ends. */
  readonly onStarted: () => void;
  readonly end: ActEnd<void, ConnectionActFailure>;
}): ReactNode {
  const { state } = useCapabilities();
  const { connection_id: id, owner, settings: stored } = connection;
  // What the person changed and has not saved; `null` shows what is stored.
  const [draft, setDraft] = useState<unknown>(null);
  const shown = draft ?? stored;
  const [errors, setErrors] = useState<SchemaFormErrors>({});
  const readiness = useFormReadiness();
  const act = useSettingsAct(id, end);
  const maySave = coversOwnerAct(state, owner, SETTINGS_ROUTE);
  const save = (): void => {
    const checked = checkFormAnswer(schema, shown);
    setErrors(checked.errors);
    if (Object.keys(checked.errors).length > 0) return;
    onStarted();
    act.mutate(checked.answer as Record<string, unknown>, {
      onSuccess: () => {
        // A change made while the save ran is not saved yet, and stays.
        setDraft((current: unknown) => (current === draft ? null : current));
      },
    });
  };
  return (
    <>
      <fieldset
        disabled={!maySave}
        className="tai-stack tai-stack-2"
        style={{ border: 'none', margin: 0, padding: 0, minWidth: 0 }}
      >
        <legend className="tai-field-label">Settings</legend>
        <span className="tai-field-hint">
          A field left empty uses the installation&apos;s value.
        </span>
        <FormReadyScope value={readiness.hold}>
          <SchemaForm
            schema={schema}
            value={shown}
            onChange={(next) => {
              setDraft(withoutEmptied(next, shown));
            }}
            emptyListWord="None accepted"
            errors={errors}
            idPrefix={`connection-settings-${id}`}
          />
        </FormReadyScope>
      </fieldset>
      {maySave ? (
        <div>
          <Button
            aria-disabled={!readiness.ready}
            pending={act.isPending}
            pendingLabel="Saving"
            onClick={save}
          >
            Save settings
          </Button>
        </div>
      ) : (
        <OutsideAccessNote>
          Saving settings is outside your access — they are shown read-only.
        </OutsideAccessNote>
      )}
    </>
  );
}
