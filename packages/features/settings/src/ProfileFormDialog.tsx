/**
 * The profile create/edit dialog: a real form (Enter-to-submit) over the profile's
 * name (create only — the identity is immutable), description, and its env map as
 * masked key/value rows (reveal-on-click for secret cells, a per-row secret toggle
 * for unowned keys). Submitting PUTs the whole document (a full replace).
 *
 * One modal holds the whole opening. An edit opens its form on a settled copy of the
 * profile: until the read of this opening comes to one, the modal shows a skeleton while
 * that read is in flight or paused offline, and walls a failed one with Retry. Once open,
 * the form stays up and follows the profile as it is read while unchanged, and holds a
 * changed draft; a failed re-read is said above the fields, and the save waits while the
 * re-read is in flight, paused offline or failed.
 *
 * `useRegisterDirty` reports a diverging draft so a tab switch confirms before the
 * unsaved profile is dropped.
 */
import { schemas } from '@tai42/api-client';
import {
  Button,
  Dialog,
  DialogForm,
  EmptyState,
  errorMessage,
  ErrorState,
  isFailedRead,
  isSettledRead,
  Skeleton,
  TextInput,
  useApi,
  useCloseOnce,
  useFollowCopy,
  useRegisterDirty,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';

import { EnvVarRows, type EnvVarRowsState, useEnvVarRows } from './env-var-rows';
import { settingsProfileKey, settingsProfilesKey, settingsProfileVersionsKey } from './keys';
import { isSecretKey, type ProfileBody } from './profile-secrets';
import { SECRET_MARKS_ENV_VAR } from './settings-secrets';

// A profile is a document applied later: a key the deployment sets is not locked in
// its editor, and the apply diff lists it among the refused keys.
const notDeploymentSet = (): boolean => false;

const fieldStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-1)',
  marginBottom: 'var(--tai-space-3)',
};

const labelStyle: CSSProperties = {
  fontSize: 'var(--tai-text-sm)',
  color: 'var(--tai-color-text-muted)',
};

const cardHeaderStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--tai-space-3)',
  marginBottom: 'var(--tai-space-4)',
};

const validationStyle: CSSProperties = {
  margin: 'var(--tai-space-3) 0 0',
  color: 'var(--tai-color-err-text)',
  fontSize: 'var(--tai-text-sm)',
};

/** The profile form fields: name (create only), description, and the env-var rows. */
function ProfileFormFields({
  editing,
  draftName,
  onDraftNameChange,
  description,
  descriptionRef,
  onDescriptionChange,
  editor,
  isSecret,
  isOwned,
}: {
  readonly editing: boolean;
  readonly draftName: string;
  readonly onDraftNameChange: (value: string) => void;
  readonly description: string;
  readonly descriptionRef: RefObject<HTMLInputElement | null>;
  readonly onDescriptionChange: (value: string) => void;
  readonly editor: EnvVarRowsState;
  readonly isSecret: (key: string) => boolean;
  readonly isOwned: (key: string) => boolean;
}): ReactNode {
  return (
    <div className="tai-stack">
      {editing ? null : (
        <div style={fieldStyle}>
          <span style={labelStyle}>Profile name</span>
          <TextInput
            aria-label="Profile name"
            value={draftName}
            placeholder="prod"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              onDraftNameChange(event.target.value);
            }}
          />
          {draftName.trim() !== '' &&
          !schemas.settingsProfileName.safeParse(draftName.trim()).success ? (
            <span style={validationStyle}>
              Names starting with “@” are reserved and cannot be used.
            </span>
          ) : null}
        </div>
      )}

      <div style={fieldStyle}>
        <span style={labelStyle}>Description</span>
        <TextInput
          ref={descriptionRef}
          aria-label="Profile description"
          value={description}
          placeholder="What this profile configures"
          autoComplete="off"
          onChange={(event) => {
            onDescriptionChange(event.target.value);
          }}
        />
      </div>

      <div style={cardHeaderStyle}>
        <span style={labelStyle}>Environment variables</span>
        <Button type="button" onClick={editor.addRow}>
          Add variable
        </Button>
      </div>

      {editor.rows.length === 0 ? (
        <EmptyState
          title="No environment variables"
          description="Add a variable to configure this profile."
        />
      ) : (
        <EnvVarRows
          rows={editor.rows}
          readOnly={false}
          secretIdPrefix="profile-secret"
          isSecret={isSecret}
          isOwned={isOwned}
          isDeploymentSet={notDeploymentSet}
          onKeyChange={editor.setKey}
          onValueChange={editor.setValue}
          onRemove={editor.removeRow}
          onToggleSecret={editor.toggleSecret}
        />
      )}

      {editor.rows.length > 0 && (editor.hasBlankKey || editor.hasDuplicateKey) ? (
        <p role="alert" style={validationStyle}>
          Variable names must be unique and non-empty.
        </p>
      ) : null}
    </div>
  );
}

function ProfileFormBody({
  name,
  read,
  initial,
  ownedSecret,
  replacesPlaceholder,
  onSubmitted,
  onFailed,
  onClose,
}: {
  readonly name: string | null;
  /** The read of the profile being edited; `null` for a create. */
  readonly read: UseQueryResult<ProfileBody> | null;
  readonly initial: ProfileBody;
  readonly ownedSecret: ReadonlyMap<string, boolean>;
  /** The form mounts in an already open modal, so it takes the focus the modal gave at open. */
  readonly replacesPlaceholder: boolean;
  readonly onSubmitted: (name: string) => void;
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const editing = name !== null;
  const errorScope = editing ? 'edit profile' : 'create profile';

  const editor = useEnvVarRows({ env: initial.env, secretKeys: initial.secret_keys });
  const [draftName, setDraftName] = useState(name ?? '');
  const [description, setDescription] = useState(initial.description);

  // Only an edit waits on a placeholder, and the description is an edit's first field.
  const descriptionRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (replacesPlaceholder) descriptionRef.current?.focus();
  }, [replacesPlaceholder]);

  // The served profile-name document rules a user profile's name (a reserved `@` name fails it).
  const nameValid = editing || schemas.settingsProfileName.safeParse(draftName.trim()).success;
  const isValid = nameValid && !editor.hasBlankKey && !editor.hasDuplicateKey;

  const currentSignature = JSON.stringify({
    name: draftName,
    description,
    rows: editor.rows.map((row) => [row.key, row.value]),
    secrets: [...editor.secretKeys].sort(),
  });
  const signatureOf = (copy: ProfileBody): string =>
    JSON.stringify({
      name: name ?? '',
      description: copy.description,
      rows: Object.entries(copy.env).filter(([key]) => key !== SECRET_MARKS_ENV_VAR),
      secrets: [...copy.secret_keys].sort(),
    });
  // While the form is unchanged, a newer copy of the profile becomes the form.
  const taken = useFollowCopy(
    initial,
    (copy) => currentSignature !== signatureOf(copy),
    (copy) => {
      editor.reseed({ env: copy.env, secretKeys: copy.secret_keys });
      setDescription(copy.description);
    },
  );
  useRegisterDirty(currentSignature !== signatureOf(taken));

  const isOwned = (key: string): boolean => ownedSecret.has(key);
  const isSecret = (key: string): boolean => isSecretKey(key, editor.secretKeys, ownedSecret);
  // The PUT replaces the whole document, so it waits for a copy that is settled and read.
  const copyUnsettled = read !== null && !isSettledRead(read);

  const saveMutation = useMutation({
    mutationFn: ({ target, body }: { target: string; body: ProfileBody }) =>
      api.putSettingsProfile(target, body),
    onError: (error, { target }) => {
      onFailed({
        error,
        scope: errorScope,
        about: `${editing ? 'save' : 'create'} profile ${target}`,
      });
    },
  });

  const submit = async (): Promise<void> => {
    const target = editing ? name : draftName.trim();
    const env: Record<string, string> = {};
    for (const row of editor.rows) env[row.key] = row.value;
    const presentKeys = new Set(editor.rows.map((row) => row.key));
    // The stored secret_keys are the present, unowned marks (an owned key's secret
    // state is class-derived, never mirrored into the profile band).
    const marks = [...editor.secretKeys]
      .filter((key) => presentKeys.has(key) && !isOwned(key))
      .sort();
    await saveMutation.mutateAsync({ target, body: { description, env, secret_keys: marks } });
    onSubmitted(target);
  };

  return (
    <DialogForm
      submitLabel={editing ? 'Save profile' : 'Create profile'}
      pendingLabel={editing ? 'Saving' : 'Creating'}
      errorScope={errorScope}
      submitDisabled={!isValid || copyUnsettled}
      onSubmit={submit}
      onClose={onClose}
    >
      <ProfileFormFields
        editing={editing}
        draftName={draftName}
        onDraftNameChange={setDraftName}
        description={description}
        descriptionRef={descriptionRef}
        onDescriptionChange={setDescription}
        editor={editor}
        isSecret={isSecret}
        isOwned={isOwned}
      />
    </DialogForm>
  );
}

export function ProfileFormDialog({
  name,
  ownedSecret,
  onFailed,
  onClose,
}: {
  /** The profile being edited, or `null` to create a new one. */
  readonly name: string | null;
  readonly ownedSecret: ReadonlyMap<string, boolean>;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const editing = name !== null;

  const bodyQuery = useQuery({
    queryKey: settingsProfileKey(name ?? ''),
    queryFn: ({ signal }) => api.getSettingsProfile(name ?? '', signal),
    enabled: editing,
  });
  const close = useCloseOnce(onClose);
  // A copy a closed dialog left in the cache may be behind the save that closed it: the
  // form opens only on a settled copy. Once open it stays, so a later re-read never takes
  // away what is typed.
  const settled = isSettledRead(bodyQuery);
  const [opened, setOpened] = useState(!editing);
  if (!opened && settled) setOpened(true);
  const [waitedAtOpen] = useState(editing && !settled);

  let body: ReactNode;
  if (opened) {
    body = (
      <ProfileFormBody
        name={name}
        read={editing ? bodyQuery : null}
        initial={bodyQuery.data ?? { description: '', env: {}, secret_keys: [] }}
        ownedSecret={ownedSecret}
        replacesPlaceholder={waitedAtOpen}
        onSubmitted={(savedName) => {
          void queryClient.invalidateQueries({ queryKey: settingsProfilesKey });
          void queryClient.invalidateQueries({ queryKey: settingsProfileKey(savedName) });
          void queryClient.invalidateQueries({ queryKey: settingsProfileVersionsKey(savedName) });
        }}
        onFailed={onFailed}
        onClose={close}
      />
    );
  } else if (isFailedRead(bodyQuery)) {
    body = (
      <>
        <ErrorState
          message={errorMessage(bodyQuery.error)}
          onRetry={() => void bodyQuery.refetch()}
        />
        <div className="tai-dialog-actions">
          <Button type="button" onClick={close}>
            Close
          </Button>
        </div>
      </>
    );
  } else {
    body = <Skeleton height={120} />;
  }

  return (
    <Dialog
      title={editing ? `Edit profile — ${name}` : 'Create profile'}
      refreshReads={editing && opened ? [bodyQuery] : []}
      open
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      {body}
    </Dialog>
  );
}
