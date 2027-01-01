/**
 * An administrator's field for the publish domain. It writes `TAI_PUBLICATIONS_DOMAIN` through the
 * deployment's environment, where an empty value deletes the key. The value is shown read-only where
 * the deployment's own environment sets it, or where the configuration is read-only.
 */
import { type ApiClient, summarizeFleetFanout } from '@tai42/api-client';
import {
  Button,
  errorMessage,
  ErrorState,
  Field,
  FleetOutcomeReport,
  hasFleetOutcome,
  publishingKey,
  readAgain,
  Skeleton,
  TextInput,
  useApi,
  useFollowCopy,
  useRegisterDirty,
  useRegisterRefreshableRead,
  useToldOnceGone,
  WriteFailure,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

/** The setting that holds the publish domain. */
export const DOMAIN_VARIABLE = 'TAI_PUBLICATIONS_DOMAIN';
const LABEL = 'Publish domain';
const SCOPE = 'publish domain';

/** Under the publishing facts' key: what reads the facts again reads the setting again too. */
const domainSettingKey = [...publishingKey, 'domain-setting'] as const;

/** The variable as the settings screen reads it, and why it may not be edited here. */
interface DomainSetting {
  readonly value: string;
  /** The deployment's own environment sets the variable. */
  readonly pinned: boolean;
  /** The deployment's configuration takes no write. */
  readonly readOnly: boolean;
}

async function readDomainSetting(api: ApiClient, signal: AbortSignal): Promise<DomainSetting> {
  const [schema, mode] = await Promise.all([
    api.getSettingsSchema(signal),
    api.getConfigMode(signal),
  ]);
  const field = schema.groups
    .flatMap((group) => group.fields)
    .find(({ env_var }) => env_var === DOMAIN_VARIABLE);
  if (field === undefined) throw new Error(`The deployment lists no setting ${DOMAIN_VARIABLE}.`);
  return {
    value: typeof field.value === 'string' ? field.value : '',
    pinned: field.value_source === 'deployment',
    readOnly: mode.read_only,
  };
}

/** What a landed save says: the fleet's report where it has something to say, else "Saved.". */
function SaveOutcome({
  reply,
}: {
  readonly reply: Awaited<ReturnType<ApiClient['setEnvConfig']>>;
}): ReactNode {
  const summary = summarizeFleetFanout(reply);
  if (hasFleetOutcome(summary, reply.recycle)) {
    return <FleetOutcomeReport summary={summary} recycle={reply.recycle} scope={SCOPE} />;
  }
  return (
    <p role="status" style={{ margin: 0 }}>
      Saved.
    </p>
  );
}

interface DomainFormProps {
  /** The value the server holds. */
  readonly stored: string;
  /** The page's line of a write refused once this form is gone. */
  readonly lineEnds: WriteLineEnds;
}

function DomainForm({ stored, lineEnds }: DomainFormProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(stored);
  useFollowCopy(stored, () => false, setDraft);
  const changed = draft !== stored;
  useRegisterDirty(changed);

  const failedOnceGone = useToldOnceGone(lineEnds.failed);
  const save = useMutation({
    mutationFn: (domain: string) => api.setEnvConfig({ env: { [DOMAIN_VARIABLE]: domain } }),
    onError: (error) => {
      failedOnceGone({ error, scope: SCOPE, about: 'save the publish domain' });
    },
    // A write whose answer is a failure may stand all the same.
    onSettled: () => readAgain(queryClient, publishingKey),
  });

  return (
    <form
      className="tai-stack tai-stack-3"
      onSubmit={(event) => {
        event.preventDefault();
        lineEnds.opened();
        save.mutate(draft);
      }}
    >
      <Field label={LABEL}>
        <TextInput
          value={draft}
          readOnly={save.isPending}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            save.reset();
            setDraft(event.target.value);
          }}
        />
      </Field>
      {save.isError ? <WriteFailure error={save.error} scope={SCOPE} /> : null}
      {save.isSuccess ? <SaveOutcome reply={save.data} /> : null}
      <div className="tai-row">
        <Button
          type="submit"
          variant="primary"
          disabled={!changed}
          pending={save.isPending}
          pendingLabel="Saving"
        >
          Save
        </Button>
      </div>
    </form>
  );
}

export interface PublishDomainFieldProps {
  /** The page's line of a write refused once this field is gone. */
  readonly lineEnds: WriteLineEnds;
}

export function PublishDomainField({ lineEnds }: PublishDomainFieldProps): ReactNode {
  const api = useApi();
  const setting = useQuery({
    queryKey: domainSettingKey,
    queryFn: ({ signal }) => readDomainSetting(api, signal),
  });
  useRegisterRefreshableRead(setting);

  if (setting.isLoadingError) {
    return (
      <ErrorState message={errorMessage(setting.error)} onRetry={() => void setting.refetch()} />
    );
  }
  if (setting.data === undefined) return <Skeleton height={64} />;

  const { value, pinned, readOnly } = setting.data;
  if (pinned || readOnly) {
    return (
      <Field
        label={LABEL}
        description={
          pinned
            ? "Set by the deployment's environment."
            : 'Configuration is read-only for this deployment.'
        }
      >
        <TextInput value={value} disabled />
      </Field>
    );
  }
  return <DomainForm stored={value} lineEnds={lineEnds} />;
}
