/**
 * The Environment tab (raw view — the escape hatch): editable key/value rows
 * over the deployment's environment map (`GET /api/config/env` →
 * `{ env, secret_keys, deployment_keys }`). Rows can be added, edited, and removed (no blank or
 * duplicate keys); Save posts the assembled map and marks through `setEnvConfig`.
 *
 * Secret marking: keys OWNED by a registered settings class show their
 * class-derived secret state READ-ONLY (no toggle — the owning class decides).
 * Keys owned by NO settings class get a per-row secret toggle that updates the
 * operator's secret marks; the marks ride out in the same Save as its
 * `secret_keys` list. Any row whose key is effectively secret renders MASKED
 * through `RevealInput` (reveal-on-click; display masking only, never logged).
 *
 * A row whose key the server names in `deployment_keys` (a stored key the deployment's
 * own environment sets, aliases of a deployment-set settings field included) is locked:
 * its name and value are not editable, and it wears a "Set by the deployment" badge
 * with a note that the stored value is not used. The deployment's value wins over a
 * stored copy; Remove still deletes it, and Save carries it unchanged otherwise.
 * A row added in the editor is never locked, whatever name it is given: a Save that sets
 * a key the deployment sets is refused by the server, and the refusal names the key.
 *
 * The `TAI_ENV_SECRET_KEYS` variable itself is managed through the toggles, not
 * as a raw row, so it is hidden from the row list to avoid a duplicate editor.
 *
 * After a Save, the fleet report surfaces any failed propagation, and a change to a
 * recycle-class setting shows the worker recycle it rolled (the shared recycle rows; a
 * stopped roll says where and why). A Save refused once the tab is gone is said on the page's
 * line.
 *
 * <Spinner> while loading; a failed opening read walls with <ErrorState>; a failed re-read
 * of a read on screen is said above the screen's content, the draft kept. Save waits while
 * the copy is being read again, its re-read is paused offline, or its last re-read failed.
 * The rows are held while a save runs and until the variables it left are read back; a save
 * refused before it wrote frees them at once.
 * Read-only config mode disables every control.
 */
import { isRefusedBeforeWriting, summarizeFleetFanout } from '@tai42/api-client';
import {
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  FleetOutcomeReport,
  isSettledRead,
  Spinner,
  useApi,
  useFollowCopy,
  useRegisterDirty,
  useRegisterRefreshableRead,
  useToldOnceGone,
  WriteFailure,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { type CSSProperties, type ReactNode, useState } from 'react';

import { type EnvVarRow, EnvVarRows, useEnvVarRows } from './env-var-rows';
import { envConfigKey, settingsSchemaKey } from './keys';
import { ownedSecretMap, SECRET_MARKS_ENV_VAR } from './settings-secrets';

const headerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--tai-space-3)',
  marginBottom: 'var(--tai-space-4)',
};

const heldRowsStyle: CSSProperties = { border: 'none', margin: 0, padding: 0, minWidth: 0 };

const headingStyle: CSSProperties = {
  margin: 0,
  fontSize: 'var(--tai-text-lg)',
  color: 'var(--tai-color-text)',
};

const noticeStyle: CSSProperties = {
  margin: '0 0 var(--tai-space-4)',
  padding: 'var(--tai-space-3)',
  borderRadius: 'var(--tai-radius-md)',
  border: '1px solid var(--tai-color-border)',
  background: 'var(--tai-color-surface)',
  color: 'var(--tai-color-text-muted)',
  fontSize: 'var(--tai-text-sm)',
};

const validationStyle: CSSProperties = {
  margin: 'var(--tai-space-3) 0 0',
  color: 'var(--tai-color-err-text)',
  fontSize: 'var(--tai-text-sm)',
};

const footerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--tai-space-3)',
  marginTop: 'var(--tai-space-4)',
};

/** The save-pending line: an inline spinner beside the honest upper-bound copy. */
const pendingStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--tai-space-2)',
  margin: 0,
  color: 'var(--tai-color-text-muted)',
  fontSize: 'var(--tai-text-sm)',
};

/**
 * The body a Save posts. `POST /api/config/env` MERGES `env`: an omitted key is
 * preserved and a key is deleted only when posted with value ''. So a key the
 * operator removed (loaded from the server env but no longer a row) is posted as
 * '' or the merge writes it straight back — a silent no-op on the Remove button. A
 * rename lands here too (old key deleted, new key a fresh row). The marks are
 * managed via toggles and REPLACE the stored set through `secret_keys`: they hold
 * ONLY keys still present as a row and NOT owned by a settings class (an owned key's
 * secret state is class-derived, never mirrored here).
 */
interface EnvSave {
  readonly env: Record<string, string>;
  readonly secret_keys: string[];
}

function assembleEnvSave(input: {
  readonly rows: readonly EnvVarRow[];
  readonly initialEnv: Record<string, string>;
  readonly secretKeys: ReadonlySet<string>;
  readonly isOwned: (key: string) => boolean;
}): EnvSave {
  const { rows, initialEnv, secretKeys, isOwned } = input;
  const env: Record<string, string> = {};
  for (const row of rows) env[row.key] = row.value;
  const presentKeys = new Set(rows.map((row) => row.key));
  for (const key of Object.keys(initialEnv)) {
    if (key !== SECRET_MARKS_ENV_VAR && !presentKeys.has(key)) env[key] = '';
  }
  const marks = [...secretKeys].filter((key) => presentKeys.has(key) && !isOwned(key)).sort();
  return { env, secret_keys: marks };
}

/** The Save button and its fleet-reload pending line — hidden in read-only mode. */
function EnvSaveFooter({
  readOnly,
  disabled,
  copyUnsettled,
  pending,
  awaitingCopy,
  onSave,
}: {
  readonly readOnly: boolean;
  readonly disabled: boolean;
  /** The copy the rows were read from is not settled: the button is held, its focus kept. */
  readonly copyUnsettled: boolean;
  readonly pending: boolean;
  /** A save landed, or may have, and the variables it left are not read back yet. */
  readonly awaitingCopy: boolean;
  readonly onSave: () => void;
}): ReactNode {
  if (readOnly) return null;
  return (
    <div style={footerStyle}>
      <Button
        type="button"
        variant="primary"
        disabled={disabled}
        aria-disabled={copyUnsettled}
        onClick={onSave}
        pending={pending}
        pendingLabel="Applying"
      >
        Save
      </Button>
      {pending ? (
        <span role="status" style={pendingStyle}>
          <Spinner label="Applying" />
          Applying settings across the fleet - this can take up to 30 seconds.
        </span>
      ) : awaitingCopy ? (
        <span role="status" style={pendingStyle}>
          The variables can be edited once they are read back from the server.
        </span>
      ) : null}
    </div>
  );
}

interface EditorProps {
  /** The read the rows come from; Save waits until it is settled. */
  readonly envRead: UseQueryResult;
  /** The read the owned keys come from; Save waits until it is settled. */
  readonly schemaRead: UseQueryResult;
  readonly initialEnv: Record<string, string>;
  readonly initialSecretKeys: readonly string[];
  readonly ownedSecret: Map<string, boolean>;
  readonly deploymentSet: ReadonlySet<string>;
  readonly readOnly: boolean;
  /** The page's line of a write refused once this form is gone. */
  readonly lineEnds: WriteLineEnds;
}

function EnvironmentEditor({
  envRead,
  schemaRead,
  initialEnv,
  initialSecretKeys,
  ownedSecret,
  deploymentSet,
  readOnly,
  lineEnds,
}: EditorProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();

  const editor = useEnvVarRows({ env: initialEnv, secretKeys: initialSecretKeys });

  // The server state the rows were seeded from. When it MOVES — this editor's own
  // save, or a background refetch — the rows are re-seeded DURING RENDER (React's
  // adjust-state-on-prop-change pattern) so a stale edit can never clobber newer
  // server state. Not by remounting on a `key`: this editor is what writes the env,
  // so a remount keyed on it tears the editor down the instant its own Save lands,
  // dropping the keyboard caret from the Save button onto `document.body`
  // (WCAG 2.4.3) and deleting the fleet report the save just produced.
  useFollowCopy(
    { env: initialEnv, secretKeys: initialSecretKeys },
    () => false,
    (copy) => {
      editor.reseed(copy);
    },
  );

  // The rows are taken whole from the copy read after a save, so none is edited over the copy the
  // save left out of date: this is the time that copy was read.
  const [outdatedAt, setOutdatedAt] = useState<number | null>(null);
  const awaitingCopy = outdatedAt !== null && envRead.dataUpdatedAt <= outdatedAt;
  const holdRowsUntilReadBack = (): void => {
    setOutdatedAt(queryClient.getQueryState(envConfigKey)?.dataUpdatedAt ?? null);
    void queryClient.invalidateQueries({ queryKey: envConfigKey });
  };
  const failedOnceGone = useToldOnceGone(lineEnds.failed);
  const mutation = useMutation({
    mutationFn: (body: EnvSave) => api.setEnvConfig(body),
    onSuccess: holdRowsUntilReadBack,
    onError: (error) => {
      // The write may stand although its answer is a failure.
      if (!isRefusedBeforeWriting(error)) holdRowsUntilReadBack();
      failedOnceGone({ error, scope: 'environment', about: 'save the environment' });
    },
  });

  const isValid = !editor.hasBlankKey && !editor.hasDuplicateKey;
  // The body diffs the rows against the copy read; over a copy whose re-read is in
  // flight, paused or failed, a removed key may be missing from it and so never posted as ''.
  const copyUnsettled = !isSettledRead(envRead) || !isSettledRead(schemaRead);

  // Report to the enclosing tab guard whenever the editable state has diverged from
  // the server baseline, so a tab switch / navigation / unload confirms before the
  // fleet-reloading env is dropped unsaved. A read-only editor is never dirty.
  const currentSignature = JSON.stringify({
    rows: editor.rows.map((row) => [row.key, row.value]),
    secrets: [...editor.secretKeys].sort(),
  });
  const initialSignature = JSON.stringify({
    rows: Object.entries(initialEnv).filter(([key]) => key !== SECRET_MARKS_ENV_VAR),
    secrets: [...initialSecretKeys].sort(),
  });
  useRegisterDirty(!readOnly && currentSignature !== initialSignature);

  const isOwned = (key: string): boolean => ownedSecret.has(key);
  const isSecret = (key: string): boolean =>
    isOwned(key) ? (ownedSecret.get(key) ?? false) : editor.secretKeys.has(key);
  const isDeploymentSet = (key: string): boolean => deploymentSet.has(key);

  const onSave = (): void => {
    lineEnds.opened();
    mutation.mutate(
      assembleEnvSave({
        rows: editor.rows,
        initialEnv,
        secretKeys: editor.secretKeys,
        isOwned,
      }),
    );
  };

  return (
    <Card>
      <fieldset disabled={mutation.isPending || awaitingCopy} style={heldRowsStyle}>
        <div style={headerStyle}>
          <h3 style={headingStyle}>Environment variables</h3>
          {readOnly ? null : (
            <Button type="button" onClick={editor.addRow}>
              Add variable
            </Button>
          )}
        </div>

        {readOnly ? (
          <p role="note" style={noticeStyle}>
            Configuration is read-only for this deployment. Environment variables cannot be edited
            here.
          </p>
        ) : null}

        {editor.rows.length === 0 ? (
          <EmptyState
            title="No environment variables"
            description={
              readOnly
                ? 'This deployment exposes no configured environment variables.'
                : 'Add a variable to configure this deployment.'
            }
          />
        ) : (
          <EnvVarRows
            rows={editor.rows}
            readOnly={readOnly}
            secretIdPrefix="env-secret"
            isSecret={isSecret}
            isOwned={isOwned}
            isDeploymentSet={isDeploymentSet}
            onKeyChange={editor.setKey}
            onValueChange={editor.setValue}
            onRemove={editor.removeRow}
            onToggleSecret={editor.toggleSecret}
          />
        )}
      </fieldset>

      {!readOnly && editor.rows.length > 0 && !isValid ? (
        <p role="alert" style={validationStyle}>
          Variable names must be unique and non-empty.
        </p>
      ) : null}

      {mutation.isError ? (
        <div style={{ marginTop: 'var(--tai-space-4)' }}>
          <WriteFailure error={mutation.error} scope="environment" />
        </div>
      ) : null}

      {mutation.isSuccess ? (
        <div style={{ marginTop: 'var(--tai-space-4)' }}>
          <FleetOutcomeReport
            summary={summarizeFleetFanout(mutation.data)}
            recycle={mutation.data.recycle}
            scope="environment"
          />
        </div>
      ) : null}

      <EnvSaveFooter
        readOnly={readOnly}
        disabled={!isValid}
        copyUnsettled={copyUnsettled}
        pending={mutation.isPending}
        awaitingCopy={awaitingCopy}
        onSave={onSave}
      />
    </Card>
  );
}

export interface EnvironmentTabProps {
  readonly readOnly: boolean;
  /** The page's line of a write refused once this form is gone. */
  readonly lineEnds: WriteLineEnds;
}

export function EnvironmentTab({ readOnly, lineEnds }: EnvironmentTabProps): ReactNode {
  const api = useApi();

  const envQuery = useQuery({
    queryKey: envConfigKey,
    queryFn: ({ signal }) => api.getEnvConfig(signal),
  });
  const schemaQuery = useQuery({
    queryKey: settingsSchemaKey,
    queryFn: ({ signal }) => api.getSettingsSchema(signal),
  });
  useRegisterRefreshableRead(envQuery);
  useRegisterRefreshableRead(schemaQuery);

  for (const query of [envQuery, schemaQuery]) {
    if (query.isLoadingError) {
      return (
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      );
    }
  }
  if (envQuery.data === undefined || schemaQuery.data === undefined) {
    return <Spinner label="Loading environment" />;
  }

  const { env, secret_keys, deployment_keys } = envQuery.data;
  const ownedSecret = ownedSecretMap(schemaQuery.data);
  const deploymentSet = new Set(deployment_keys);

  return (
    <EnvironmentEditor
      envRead={envQuery}
      schemaRead={schemaQuery}
      initialEnv={env}
      initialSecretKeys={secret_keys}
      ownedSecret={ownedSecret}
      deploymentSet={deploymentSet}
      readOnly={readOnly}
      lineEnds={lineEnds}
    />
  );
}
