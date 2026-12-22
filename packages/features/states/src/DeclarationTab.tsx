/**
 * The Declaration tab and the Declare-state create dialog. Both author a state's base
 * schema (the `TemplatedText | dict` union, through `SchemaField`), the subject kinds it
 * serves (`TagsInput`) with a default kind (`Select`), and an optional retention window.
 * When the base schema is a stored template reference, the tab also shows the
 * platform-resolved effective schema read-only beneath the field. The attached subtrees a
 * template contributes are shown read-only with a `template` badge — they are edited on
 * the Templates tab, never here (an attachment composes into the effective schema, so
 * editing the base never rewrites a template's fragment).
 *
 * A save is a declaration PUT. With records present the server accepts a compatible schema
 * every record fits. A schema that narrows the stored one is refused unless the save carries
 * a migration program that rewrites every record to fit it: the migration's refusals show
 * beneath the schema, with the program; any other refusal shows by Save, and one that lands once
 * the tab is gone on the page's write line.
 */
import {
  apiRoutes,
  servedConstants,
  type StateDeclarationBody,
  type StateDetail,
} from '@tai42/api-client';
import {
  Badge,
  Button,
  errorMessage,
  ErrorState,
  FeatureDisabled,
  featureDisabledMessage,
  Field,
  FormDialog,
  isFeatureDisabled,
  JsonTree,
  NumberInput,
  OutsideAccessNote,
  Select,
  Skeleton,
  TagsInput,
  templatedTextCatalog,
  templatedTextReads,
  TextInput,
  useApi,
  useCanWrite,
  useRegisterRefreshableRead,
  useToldOnceGone,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type ReactNode, useMemo, useState } from 'react';

import { stateStatsKey } from './keys';
import { MigrationProgramSection } from './MigrationProgramSection';
import { type MigrationSaved, MigrationSavedLine } from './MigrationSavedLine';
import {
  SchemaField,
  type SchemaFieldChange,
  type SchemaUnion,
  storedSchemaRef,
} from './SchemaField';
import { useMigrationProgram } from './useMigrationProgram';
import { useSchemaChangeRefresh } from './useSchemaChangeRefresh';

const PERSON_KIND = servedConstants.PERSON_KIND;

/** The mutable declaration fields the editor authors, shared by create and edit. */
interface DeclarationDraft {
  /**
   * The base schema as the served `TemplatedText | dict` union: an inline schema dict, or a
   * stored template reference the platform renders to the schema; `null` when unset.
   */
  readonly schema: SchemaUnion | null;
  readonly description: string;
  readonly schemaValid: boolean;
  readonly subjectKinds: string[];
  readonly defaultKind: string;
  readonly retentionDays: string;
}

/** Build the wire declaration body from a draft; the caller has already validated it. */
function toBody(name: string, draft: DeclarationDraft): StateDeclarationBody {
  const retention = draft.retentionDays.trim();
  return {
    name,
    description: draft.description,
    schema: draft.schema ?? {},
    subject_kinds: draft.subjectKinds,
    default_subject_kind: draft.defaultKind,
    retention_days: retention === '' ? null : Number(retention),
  };
}

/**
 * The draft's initial base schema from a served declaration: a stored template reference as
 * is, a non-empty inline dict as is, an empty or absent schema as the unset `null`.
 */
function initialSchema(served: StateDetail['schema']): SchemaUnion | null {
  if (served === undefined) return null;
  if (storedSchemaRef(served) !== null) return served;
  return Object.keys(served).length > 0 ? served : null;
}

/** Whether a draft is complete enough to submit (schema valid, ≥1 kind, default in kinds). */
function draftReady(draft: DeclarationDraft): boolean {
  return (
    draft.schemaValid &&
    draft.subjectKinds.length > 0 &&
    draft.defaultKind !== '' &&
    draft.subjectKinds.includes(draft.defaultKind)
  );
}

/** The subject section: the kinds a state serves + the ambient default among them. */
function SubjectSection({
  subjectKinds,
  defaultKind,
  disabled,
  onKinds,
  onDefault,
}: {
  readonly subjectKinds: string[];
  readonly defaultKind: string;
  readonly disabled: boolean;
  readonly onKinds: (next: string[]) => void;
  readonly onDefault: (next: string) => void;
}): ReactNode {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-3)' }}>
      <Field
        label="Subject kinds"
        description={
          subjectKinds.includes(PERSON_KIND)
            ? 'Keys are person ids from the conversations identity store.'
            : 'The subject families this state serves.'
        }
      >
        <TagsInput
          value={subjectKinds}
          onChange={onKinds}
          disabled={disabled}
          aria-label="Subject kinds"
        />
      </Field>
      <Field label="Default subject kind">
        <Select
          value={defaultKind}
          onValueChange={onDefault}
          disabled={disabled}
          aria-label="Default subject kind"
          placeholder="Choose a kind"
          options={subjectKinds.map((kind) => ({ value: kind, label: kind }))}
        />
      </Field>
    </div>
  );
}

/** The retention field: an optional positive day count; blank keeps records forever. */
function RetentionField({
  value,
  disabled,
  onChange,
}: {
  readonly value: string;
  readonly disabled: boolean;
  readonly onChange: (next: string) => void;
}): ReactNode {
  return (
    <Field
      label="Retention (days)"
      description="Records older than this are pruned. Blank keeps them forever."
    >
      <NumberInput
        value={value}
        min={1}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </Field>
  );
}

const DECLARE = 'declare state';

export function DeclareStateDialog({
  onClose,
  onFailed,
  onCreated,
}: {
  readonly onClose: () => void;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onCreated: (name: string) => void;
}): ReactNode {
  const api = useApi();
  const refresh = useSchemaChangeRefresh();
  const [name, setName] = useState('');
  const [draft, setDraft] = useState<DeclarationDraft>({
    description: '',
    schema: null,
    schemaValid: true,
    subjectKinds: [],
    defaultKind: '',
    retentionDays: '',
  });

  const nameValid = /^[a-z0-9][a-z0-9_-]*$/.test(name);
  const ready = nameValid && draftReady(draft);

  const declareMutation = useMutation({
    mutationFn: (body: StateDeclarationBody) => api.putState(body.name, body),
    onError: (error, body) => {
      onFailed({ error, scope: DECLARE, about: `${DECLARE} ${body.name}` });
    },
  });

  const submit = async (): Promise<void> => {
    await declareMutation.mutateAsync(toBody(name, draft));
    await refresh(name);
    onCreated(name);
  };

  return (
    <FormDialog
      title="Declare a state"
      submitLabel="Declare"
      pendingLabel="Declaring"
      errorScope={DECLARE}
      submitDisabled={!ready}
      onSubmit={submit}
      onClose={onClose}
    >
      <Field
        label="Name"
        error={
          name !== '' && !nameValid ? 'Lowercase letters, digits, `_` and `-` only.' : undefined
        }
      >
        <TextInput
          value={name}
          placeholder="e.g. profile"
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
      </Field>
      <Field label="Description">
        <TextInput
          value={draft.description}
          onChange={(event) => {
            setDraft((d) => ({ ...d, description: event.target.value }));
          }}
        />
      </Field>
      <DeclarationEditorBody draft={draft} onDraft={setDraft} />
    </FormDialog>
  );
}

/** The schema + subject + retention editor body, shared by the dialog and the tab. */
function DeclarationEditorBody({
  draft,
  disabled = false,
  onDraft,
  attachments,
  resolvedSchema,
  belowSchema,
}: {
  readonly draft: DeclarationDraft;
  /** The fields show the declaration and take no edit. */
  readonly disabled?: boolean;
  readonly onDraft: (updater: (d: DeclarationDraft) => DeclarationDraft) => void;
  readonly attachments?: readonly { template: string; path: string[] }[];
  /**
   * The platform-resolved `effective_schema` of the SAVED declaration, shown read-only when
   * its base schema is a stored template reference (an `id` alone does not reveal the shape).
   * Absent on a create, where nothing is resolved yet.
   */
  readonly resolvedSchema?: Record<string, unknown> | null;
  /** What the tab shows beneath the schema; a create has nothing to show there. */
  readonly belowSchema?: ReactNode;
}): ReactNode {
  // The stored templates the schema field's picker offers, gated on a storage backend being
  // present (a storage-free deployment is supported).
  const reads = templatedTextReads(useApi());
  const storageQuery = useQuery(reads.storage);
  const templatesQuery = useQuery(reads.templateNames(storageQuery.data));
  useRegisterRefreshableRead(storageQuery);
  useRegisterRefreshableRead(templatesQuery);
  const catalog = templatedTextCatalog(storageQuery, templatesQuery);

  const onSchema = (change: SchemaFieldChange): void => {
    onDraft((d) => ({ ...d, schema: change.schema, schemaValid: change.valid }));
  };
  const storedBase = storedSchemaRef(draft.schema);
  return (
    <>
      <SchemaField
        label="Base schema"
        description="The document shape for a subject before any template is attached."
        value={draft.schema}
        disabled={disabled}
        onChange={onSchema}
        catalog={catalog}
      />
      {storedBase !== null && resolvedSchema !== undefined && resolvedSchema !== null ? (
        <Field label="Resolved schema" description="Resolved from the stored template." group>
          <JsonTree data={resolvedSchema} label="Resolved schema" />
        </Field>
      ) : null}
      {belowSchema}
      {attachments !== undefined && attachments.length > 0 ? (
        <Field
          label="Attached subtrees"
          description="Edited on the Templates tab; read-only here."
          group
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-1)' }}>
            {attachments.map((attachment) => (
              <div
                key={`${attachment.template}:${attachment.path.join('/')}`}
                style={{ display: 'flex', alignItems: 'center', gap: 'var(--tai-space-2)' }}
              >
                <Badge variant="primary">{attachment.template}</Badge>
                <span style={{ fontFamily: 'var(--tai-font-mono)' }}>
                  {attachment.path.length > 0 ? attachment.path.join(' / ') : '(root)'}
                </span>
              </div>
            ))}
          </div>
        </Field>
      ) : null}
      <SubjectSection
        subjectKinds={draft.subjectKinds}
        defaultKind={draft.defaultKind}
        disabled={disabled}
        onKinds={(next) => {
          onDraft((d) => ({
            ...d,
            subjectKinds: next,
            // Keep the default valid: clear it when it leaves the kind set.
            defaultKind: next.includes(d.defaultKind) ? d.defaultKind : (next[0] ?? ''),
          }));
        }}
        onDefault={(next) => {
          // `defaultKind ∈ subjectKinds` is an invariant and the Select offers no empty
          // option, so a transient empty value (Radix clears a controlled value the same
          // render its item mounts) is spurious and ignored.
          if (next !== '') onDraft((d) => ({ ...d, defaultKind: next }));
        }}
      />
      <RetentionField
        value={draft.retentionDays}
        disabled={disabled}
        onChange={(next) => {
          onDraft((d) => ({ ...d, retentionDays: next }));
        }}
      />
    </>
  );
}

/** The save action: what the last save answered and the button, or why there is none. */
function DeclarationSave({
  canSave,
  ready,
  pending,
  error,
  saved,
  onSave,
}: {
  readonly canSave: boolean;
  readonly ready: boolean;
  readonly pending: boolean;
  readonly error: Error | null;
  readonly saved: MigrationSaved | null;
  readonly onSave: () => void;
}): ReactNode {
  if (!canSave) {
    return <OutsideAccessNote>Saving a declaration is outside your access.</OutsideAccessNote>;
  }
  return (
    <>
      {error !== null ? <ErrorState message={errorMessage(error)} /> : null}
      <MigrationSavedLine saved={saved} />
      <div>
        <Button
          type="button"
          variant="primary"
          onClick={onSave}
          disabled={!ready}
          pending={pending}
          pendingLabel="Saving"
        >
          Save
        </Button>
      </div>
    </>
  );
}

export function DeclarationTab({
  state,
  writeEnds,
}: {
  readonly state: StateDetail;
  /** The page's write line, told of a refusal once this tab is gone. */
  readonly writeEnds: WriteLineEnds;
}): ReactNode {
  const api = useApi();
  const refresh = useSchemaChangeRefresh();
  const canSave = useCanWrite(apiRoutes.put_api_states_name.path, 'PUT');
  const migration = useMigrationProgram();

  const statsQuery = useQuery({
    queryKey: stateStatsKey(state.name),
    queryFn: ({ signal }) => api.getStateStats(state.name, signal),
  });

  const initial = useMemo<DeclarationDraft>(
    () => ({
      description: state.description,
      schema: initialSchema(state.schema),
      schemaValid: true,
      subjectKinds: [...state.subject_kinds],
      defaultKind: state.default_subject_kind,
      retentionDays: state.retention_days === null ? '' : String(state.retention_days),
    }),
    [state],
  );
  const [draft, setDraft] = useState<DeclarationDraft>(initial);

  const schemaChanged = JSON.stringify(draft.schema ?? {}) !== JSON.stringify(state.schema ?? {});
  const subjectsChanged =
    JSON.stringify(draft.subjectKinds) !== JSON.stringify(state.subject_kinds) ||
    draft.defaultKind !== state.default_subject_kind;
  const dirty =
    schemaChanged ||
    subjectsChanged ||
    draft.description !== state.description ||
    draft.retentionDays !== initial.retentionDays;

  const tellOnceGone = useToldOnceGone(writeEnds.failed);
  const saveMutation = useMutation({
    mutationFn: () =>
      migration.run((body) => api.putState(state.name, toBody(state.name, draft), body)),
    onSuccess: () => {
      void refresh(state.name);
    },
    onError: (error) => {
      tellOnceGone({
        error,
        scope: 'save declaration',
        about: `save the declaration of ${state.name}`,
      });
    },
  });

  if (statsQuery.isError && isFeatureDisabled(statsQuery.error)) {
    return <FeatureDisabled feature="States" message={featureDisabledMessage(statsQuery.error)} />;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}>
      {statsQuery.isPending ? <Skeleton height={16} /> : null}
      <DeclarationEditorBody
        draft={draft}
        disabled={!canSave}
        onDraft={setDraft}
        attachments={state.attachments.map((a) => ({ template: a.template, path: a.path }))}
        resolvedSchema={state.effective_schema}
        belowSchema={
          canSave ? <MigrationProgramSection migration={migration} input="document" /> : null
        }
      />
      <DeclarationSave
        canSave={canSave}
        ready={dirty && draftReady(draft)}
        pending={saveMutation.isPending}
        error={migration.refused === null ? saveMutation.error : null}
        saved={saveMutation.data ?? null}
        onSave={() => {
          writeEnds.opened();
          saveMutation.mutate();
        }}
      />
    </div>
  );
}
