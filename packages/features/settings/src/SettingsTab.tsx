/**
 * The Settings tab (schema view — the PRIMARY settings surface): renders one
 * card per registered settings class from `GET /api/config/settings-schema`,
 * with a typed input per field. Secret fields render MASKED through `RevealInput`.
 * Nested-group fields render a muted reference to the group that owns them.
 *
 * Edits accumulate into a pending `Record<env_var, string>`; Save posts the whole
 * pending map through the env merge door (`setEnvConfig`), and the save reports its fleet
 * outcome; one refused once the tab is gone is said on the page's line. The store is env
 * strings, so every edited value is serialised the way pydantic-settings re-parses it.
 *
 * <Spinner> while loading; a failed opening read — a rejected request or a zod mismatch —
 * walls with <ErrorState>; a failed re-read is said above the screen's content, the edits
 * kept. Read-only config mode disables every input and Save.
 */
import { summarizeFleetFanout } from '@tai42/api-client';
import {
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  FleetOutcomeReport,
  FormReadyScope,
  Spinner,
  useApi,
  useFormReadiness,
  useRegisterRefreshableRead,
  useToldOnceGone,
  WriteFailure,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type CSSProperties, type ReactNode, useState } from 'react';

import { headingStyle } from './card-styles';
import { envConfigKey, settingsSchemaKey } from './keys';
import { SettingsField } from './SettingsField';

const listStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-4)',
};

const groupSubtitleStyle: CSSProperties = {
  margin: '2px 0 var(--tai-space-4)',
  fontSize: 'var(--tai-text-sm)',
  color: 'var(--tai-color-text-muted)',
  fontFamily: 'var(--tai-font-mono)',
};

const fieldsStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-4)',
};

const descriptionStyle: CSSProperties = {
  margin: 0,
  fontSize: 'var(--tai-text-sm)',
  color: 'var(--tai-color-text-muted)',
};

const footerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--tai-space-3)',
  marginTop: 'var(--tai-space-2)',
};

export interface SettingsTabProps {
  readonly readOnly: boolean;
  /** The page's line of a write refused once this form is gone. */
  readonly lineEnds: WriteLineEnds;
}

export function SettingsTab({ readOnly, lineEnds }: SettingsTabProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();

  const schemaQuery = useQuery({
    queryKey: settingsSchemaKey,
    queryFn: ({ signal }) => api.getSettingsSchema(signal),
  });
  useRegisterRefreshableRead(schemaQuery);

  // Pending edits, keyed by env var. A value present here overrides the field's
  // reported value in the input and is what Save posts.
  const [pending, setPending] = useState<Record<string, string>>({});
  const readiness = useFormReadiness();

  const failedOnceGone = useToldOnceGone(lineEnds.failed);
  const mutation = useMutation({
    mutationFn: (env: Record<string, string>) => api.setEnvConfig({ env }),
    onSuccess: (_reply, sent) => {
      // An edit made while the save ran is the next save's.
      setPending((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([envVar, value]) => sent[envVar] !== value),
        ),
      );
      void queryClient.invalidateQueries({ queryKey: settingsSchemaKey });
      void queryClient.invalidateQueries({ queryKey: envConfigKey });
    },
    onError: (error) => {
      failedOnceGone({ error, scope: 'settings', about: 'save the settings' });
    },
  });

  const setValue = (envVar: string, value: string): void => {
    setPending((current) => ({ ...current, [envVar]: value }));
  };

  if (schemaQuery.isLoadingError) {
    return (
      <ErrorState
        message={errorMessage(schemaQuery.error)}
        onRetry={() => {
          void schemaQuery.refetch();
        }}
      />
    );
  }
  if (schemaQuery.data === undefined) {
    return <Spinner label="Loading settings" />;
  }

  const { groups } = schemaQuery.data;
  const hasEdits = Object.keys(pending).length > 0;

  if (groups.length === 0) {
    return (
      <Card>
        <EmptyState
          title="No settings"
          description="No settings classes are registered for this deployment."
        />
      </Card>
    );
  }

  return (
    <div style={listStyle}>
      <FormReadyScope value={readiness.hold}>
        {groups.map((group) => (
          <Card key={group.qualname}>
            <h3 style={headingStyle}>{group.name}</h3>
            <p style={groupSubtitleStyle}>{group.module}</p>
            <div style={fieldsStyle}>
              {group.fields.map((field) => (
                <SettingsField
                  key={field.name}
                  field={field}
                  pending={pending}
                  readOnly={readOnly}
                  onChange={setValue}
                />
              ))}
            </div>
          </Card>
        ))}
      </FormReadyScope>

      {mutation.isError ? (
        <div>
          <WriteFailure error={mutation.error} scope="settings" />
        </div>
      ) : null}

      {mutation.isSuccess ? (
        <FleetOutcomeReport
          summary={summarizeFleetFanout(mutation.data)}
          recycle={mutation.data.recycle}
          scope="settings"
        />
      ) : null}

      {readOnly ? (
        <p role="note" style={descriptionStyle}>
          Configuration is read-only for this deployment. Settings cannot be edited here.
        </p>
      ) : (
        <div style={footerStyle}>
          <Button
            type="button"
            variant="primary"
            disabled={!hasEdits}
            aria-disabled={!readiness.ready}
            onClick={() => {
              lineEnds.opened();
              mutation.mutate(pending);
            }}
            pending={mutation.isPending}
            pendingLabel="Saving"
          >
            Save
          </Button>
        </div>
      )}
    </div>
  );
}
