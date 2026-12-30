/**
 * The Declaration tab and the Declare-state create dialog. Both author a state's base
 * schema (the `TemplatedText | dict` union, through `SchemaField`), the subject kinds it
 * serves (`TagsInput`) with a default kind (`Select`), and an optional retention window.
 * When the base schema is a template, the tab also shows the platform-resolved effective
 * schema read-only beneath the field. The attached subtrees a template contributes are shown
 * read-only with a `template` badge — they are edited on the Templates tab, never here (an
 * attachment composes into the effective schema, so editing the base never rewrites a
 * template's fragment).
 *
 * A save is a declaration PUT. With records present the server accepts a compatible schema
 * every record fits. A schema that narrows the stored one is refused unless the save carries
 * a migration program that rewrites every record to fit it: the migration's refusals show
 * beneath the schema, with the program; any other refusal shows by Save, and one that lands once
 * the tab is gone on the page's write line. A caller who may not save — the state is another's,
 * or its write is outside their access — sees the declaration as content
 * ({@link DeclarationReadout}), not as a form.
 *
 * The tab's form follows the state as it is read while the person has changed nothing in it; the
 * dialog declares new names only, since the PUT would write over a state that has the name.
 */
import { apiRoutes, type StateDeclarationBody, type StateDetail } from '@tai42/api-client';
import {
  Button,
  coversOwnerAct,
  errorMessage,
  ErrorState,
  FeatureDisabled,
  featureDisabledMessage,
  Field,
  FormDialog,
  FormReadyScope,
  isFeatureDisabled,
  NumberInput,
  OutsideAccessNote,
  Select,
  Skeleton,
  TagsInput,
  templatedTextCatalog,
  templatedTextReads,
  TextInput,
  useApi,
  useCapabilities,
  useFollowCopy,
  useFormReadiness,
  useRegisterRefreshableRead,
  useToldOnceGone,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { type AttachedSubtree, AttachedSubtrees, ResolvedSchema } from './ComposedSchema';
import { DeclarationReadout } from './DeclarationReadout';
import { stateStatsKey } from './keys';
import { MigrationProgramSection } from './MigrationProgramSection';
import { type MigrationSaved, MigrationSavedLine } from './MigrationSavedLine';
import {
  SchemaField,
  type SchemaFieldChange,
  schemaTemplate,
  type SchemaUnion,
} from './SchemaField';
import { subjectKindsDescription } from './subjectKinds';
import { useMigrationProgram } from './useMigrationProgram';
import { useSchemaChangeRefresh } from './useSchemaChangeRefresh';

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
 * The draft's initial base schema from a served declaration: as is, an empty or absent schema
 * as the unset `null`.
 */
function initialSchema(served: StateDetail['schema']): SchemaUnion | null {
  return served !== undefined && Object.keys(served).length > 0 ? served : null;
}

/** The form a served declaration opens as. */
function draftOf(state: StateDetail): DeclarationDraft {
  return {
    description: state.description,
    schema: initialSchema(state.schema),
    schemaValid: true,
    subjectKinds: [...state.subject_kinds],
    defaultKind: state.default_subject_kind,
    retentionDays: state.retention_days === null ? '' : String(state.retention_days),
  };
}

function sameSchema(a: SchemaUnion | null, b: SchemaUnion | null): boolean {
  return JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});
}

/** Whether the person changed `draft` from `baseline`, schema text that does not parse included. */
function draftChanged(draft: DeclarationDraft, baseline: DeclarationDraft): boolean {
  return (
    !sameSchema(draft.schema, baseline.schema) ||
    draft.schemaValid !== baseline.schemaValid ||
    JSON.stringify(draft.subjectKinds) !== JSON.stringify(baseline.subjectKinds) ||
    draft.defaultKind !== baseline.defaultKind ||
    draft.description !== baseline.description ||
    draft.retentionDays !== baseline.retentionDays
  );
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
  onKinds,
  onDefault,
}: {
  readonly subjectKinds: string[];
  readonly defaultKind: string;
  readonly onKinds: (next: string[]) => void;
  readonly onDefault: (next: string) => void;
}): ReactNode {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-3)' }}>
      <Field label="Subject kinds" description={subjectKindsDescription(subjectKinds)}>
        <TagsInput value={subjectKinds} onChange={onKinds} aria-label="Subject kinds" />
      </Field>
      <Field label="Default subject kind">
        <Select
          value={defaultKind}
          onValueChange={onDefault}
          aria-label="Default subject kind"
          placeholder="Choose a kind"
          options={subjectKinds.map((kind) => ({ value: kind, label: kind }))}
        />
      </Field>
    </div>
  );
}

/** The retention field: an optional positive day count; blank uses the deployment's default. */
function RetentionField({
  value,
  onChange,
}: {
  readonly value: string;
  readonly onChange: (next: string) => void;
}): ReactNode {
  return (
    <Field
      label="Retention (days)"
      description="Records older than this are pruned. Blank uses the deployment's default retention; with no default, records are kept forever."
    >
      <NumberInput
        value={value}
        min={1}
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
    mutationFn: async (body: StateDeclarationBody) => {
      const states = await api.listStates();
      if (states.some((state) => state.name === body.name)) {
        throw new Error(`A state named “${body.name}” already exists.`);
      }
      return api.putState(body.name, body);
    },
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
      <div className="tai-stack">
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
      </div>
    </FormDialog>
  );
}

/** The schema + subject + retention editor body, shared by the dialog and the tab. */
function DeclarationEditorBody({
  draft,
  onDraft,
  attachments,
  resolvedSchema,
  schemaKey,
  belowSchema,
}: {
  readonly draft: DeclarationDraft;
  readonly onDraft: (updater: (d: DeclarationDraft) => DeclarationDraft) => void;
  readonly attachments?: readonly AttachedSubtree[];
  /**
   * The platform-resolved `effective_schema` of the SAVED declaration, shown read-only when
   * its base schema is a template (which alone does not reveal the shape). Absent on a
   * create, where nothing is resolved yet.
   */
  readonly resolvedSchema?: Record<string, unknown> | null;
  /** Changes when the form takes another schema: the schema control keeps the text it opened on. */
  readonly schemaKey?: number;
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
  return (
    <>
      <SchemaField
        key={schemaKey}
        label="Base schema"
        description="The document shape for a subject before any template is attached."
        value={draft.schema}
        onChange={onSchema}
        catalog={catalog}
      />
      {schemaTemplate(draft.schema) !== null &&
      resolvedSchema !== undefined &&
      resolvedSchema !== null ? (
        <ResolvedSchema schema={resolvedSchema} />
      ) : null}
      {belowSchema}
      {attachments !== undefined ? <AttachedSubtrees attachments={attachments} /> : null}
      <SubjectSection
        subjectKinds={draft.subjectKinds}
        defaultKind={draft.defaultKind}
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
  held,
  pending,
  error,
  saved,
  onSave,
}: {
  readonly canSave: boolean;
  readonly ready: boolean;
  /** A field holds a text its value does not carry yet. */
  readonly held: boolean;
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
          aria-disabled={held}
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
  const { state: access } = useCapabilities();
  const canSave = coversOwnerAct(access, state.owner, apiRoutes.put_api_states_name);
  const migration = useMigrationProgram();

  const statsQuery = useQuery({
    queryKey: stateStatsKey(state.name),
    queryFn: ({ signal }) => api.getStateStats(state.name, signal),
  });

  const initial = draftOf(state);
  const [draft, setDraft] = useState(initial);
  // What the form was last filled from or saved as: the person's changes are counted from it.
  const [baseline, setBaseline] = useState(initial);
  const [schemaKey, setSchemaKey] = useState(0);
  const dirty = draftChanged(draft, baseline);
  const readiness = useFormReadiness();

  const tellOnceGone = useToldOnceGone(writeEnds.failed);
  const saveMutation = useMutation({
    mutationFn: (sent: DeclarationDraft) =>
      migration.run((body) => api.putState(state.name, toBody(state.name, sent), body)),
    // The save runs until the state is read again, so the form never falls back to an older copy.
    onSuccess: (_saved, sent) => {
      setBaseline(sent);
      return refresh(state.name);
    },
    onError: (error) => {
      tellOnceGone({
        error,
        scope: 'save declaration',
        about: `save the declaration of ${state.name}`,
      });
    },
  });

  useFollowCopy(
    initial,
    () => dirty || saveMutation.isPending,
    (copy) => {
      if (!sameSchema(copy.schema, draft.schema)) setSchemaKey((key) => key + 1);
      setDraft(copy);
      setBaseline(copy);
    },
  );

  if (statsQuery.isError && isFeatureDisabled(statsQuery.error)) {
    return <FeatureDisabled feature="States" message={featureDisabledMessage(statsQuery.error)} />;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}>
      {statsQuery.isPending ? <Skeleton height={16} /> : null}
      {canSave ? (
        <FormReadyScope value={readiness.hold}>
          <DeclarationEditorBody
            draft={draft}
            onDraft={setDraft}
            attachments={state.attachments}
            schemaKey={schemaKey}
            resolvedSchema={
              sameSchema(draft.schema, state.schema ?? null) ? state.effective_schema : null
            }
            belowSchema={<MigrationProgramSection migration={migration} input="document" />}
          />
        </FormReadyScope>
      ) : (
        <DeclarationReadout state={state} />
      )}
      <DeclarationSave
        canSave={canSave}
        ready={dirty && draftReady(draft)}
        held={!readiness.ready}
        pending={saveMutation.isPending}
        error={migration.refused === null ? saveMutation.error : null}
        saved={saveMutation.data ?? null}
        onSave={() => {
          writeEnds.opened();
          saveMutation.mutate(draft);
        }}
      />
    </div>
  );
}
