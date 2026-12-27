/**
 * The attach form: pick a template (only those not yet attached), place it under its own
 * name or at an object-level path, and set its parameter and up-front declaration values.
 * Declarations can also be edited later on the attachment. An attach that narrows the schema
 * over stored records takes a migration program.
 */
import type { StateAttachBody, StateAttached, StateTemplateListItem } from '@tai42/api-client';
import type { JsonSchema } from '@tai42/studio-sdk';
import {
  defaultValueForSchema,
  errorMessage,
  ErrorState,
  Field,
  FormDialog,
  NoFiniteValueError,
  SchemaForm,
  Select,
  useApi,
  validateAgainstSchema,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, type UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useMemo, useState } from 'react';

import { MigrationProgramSection } from './MigrationProgramSection';
import {
  declarationsSchema,
  declaresAnything,
  objectLevelPaths,
  paramsSchema,
} from './stateTemplateSchemas';
import { useMigrationProgram } from './useMigrationProgram';

/** A template's starting parameter and declaration values. */
interface AttachmentSeed {
  readonly params: unknown;
  readonly declarations: unknown;
}

/**
 * Seed a chosen template's parameter and declaration values, or the message saying
 * why it cannot be attached: a schema that admits no finite value has no value the
 * user could ever submit. Any other error propagates.
 */
function seedAttachment(
  name: string,
  template: StateTemplateListItem | undefined,
): AttachmentSeed | string {
  try {
    const declarations = declarationsSchema(template);
    return {
      params: defaultValueForSchema(paramsSchema(template)),
      declarations: declarations === null ? {} : defaultValueForSchema(declarations),
    };
  } catch (error) {
    if (!(error instanceof NoFiniteValueError)) throw error;
    console.error(`Template '${name}' cannot be attached`, error);
    return `Template '${name}' cannot be attached: ${error.message}`;
  }
}

const ATTACH = 'attach template';

export interface AttachTemplateDialogProps {
  readonly stateName: string;
  readonly schema: JsonSchema;
  readonly attachedTemplates: readonly string[];
  /** The template catalog read the choices come from. */
  readonly catalog: UseQueryResult<StateTemplateListItem[]>;
  readonly onClose: () => void;
  /** Runs as each attempt starts, before its answer. */
  readonly onAttempt: () => void;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onAttached: (attached: StateAttached) => void;
}

/** The Template field: the catalog while it loads, its failure with Retry, none left, or the choice. */
function TemplateChoiceField({
  catalog,
  available,
  value,
  error,
  onValueChange,
}: {
  readonly catalog: UseQueryResult<StateTemplateListItem[]>;
  readonly available: readonly StateTemplateListItem[];
  readonly value: string;
  readonly error: string | undefined;
  readonly onValueChange: (next: string) => void;
}): ReactNode {
  if (catalog.isLoadingError) {
    return (
      <Field label="Template" group>
        <ErrorState message={errorMessage(catalog.error)} onRetry={() => void catalog.refetch()} />
      </Field>
    );
  }
  if (!catalog.isPending && available.length === 0) {
    return (
      <Field label="Template" group>
        <p style={{ margin: 0, color: 'var(--tai-color-text-muted)' }}>
          No template is left to attach.
        </p>
      </Field>
    );
  }
  return (
    <Field label="Template" error={error}>
      <Select
        value={value}
        onValueChange={onValueChange}
        aria-label="Template"
        placeholder={catalog.isPending ? 'Loading templates…' : 'Choose a template'}
        disabled={catalog.isPending}
        options={available.map((t) => ({ value: t.name, label: `${t.name} — ${t.description}` }))}
      />
    </Field>
  );
}

export function AttachTemplateDialog({
  stateName,
  schema: stateSchema,
  attachedTemplates,
  catalog,
  onClose,
  onAttempt,
  onFailed,
  onAttached,
}: AttachTemplateDialogProps): ReactNode {
  const api = useApi();
  const templates = catalog.data ?? [];
  const migration = useMigrationProgram();
  const [template, setTemplate] = useState('');
  const [templateError, setTemplateError] = useState<string | undefined>(undefined);
  const [path, setPath] = useState('');
  const selected = templates.find((t) => t.name === template);
  const paramSchema = useMemo(() => paramsSchema(selected), [selected]);
  const declSchema = declarationsSchema(selected);
  const [params, setParams] = useState<unknown>({});
  const paramErrors = useMemo(
    () => (declaresAnything(paramSchema) ? validateAgainstSchema(paramSchema, params) : {}),
    [paramSchema, params],
  );
  const [declarations, setDeclarations] = useState<unknown>({});

  const available = templates.filter((t) => !attachedTemplates.includes(t.name));
  const levels = objectLevelPaths(stateSchema);
  const ownName = levels.some((level) => level.join('/') === template) ? [] : [[template]];
  const pathOptions = [...ownName, ...levels].map((segments) => ({
    value: segments.join('/'),
    label: segments.length === 0 ? '(root)' : segments.join(' / '),
  }));

  const attachMutation = useMutation({
    mutationFn: (sent: { readonly template: string; readonly body: StateAttachBody }) =>
      api.attachStateTemplate(stateName, sent.template, sent.body),
    onError: (error, sent) => {
      onFailed({ error, scope: ATTACH, about: `${ATTACH} ${sent.template} to ${stateName}` });
    },
  });

  const onSubmit = async (): Promise<void> => {
    onAttempt();
    const pathParts = path === '' ? [] : path.split('/');
    const attached = await migration.run((body) =>
      attachMutation.mutateAsync({
        template,
        body: {
          path: pathParts,
          parameters: (params ?? {}) as Record<string, unknown>,
          declarations: (declarations ?? {}) as Record<string, unknown>,
          migration: body,
        },
      }),
    );
    onAttached(attached);
  };

  return (
    <FormDialog
      title={`Attach template to '${stateName}'`}
      refreshReads={[catalog]}
      submitLabel="Attach"
      pendingLabel="Attaching"
      errorScope={ATTACH}
      submitDisabled={template === '' || Object.keys(paramErrors).length > 0}
      onSubmit={onSubmit}
      onClose={onClose}
      failureShownInBody={(error) => api.stateMigrationRefusalFromError(error) !== null}
    >
      <TemplateChoiceField
        catalog={catalog}
        available={available}
        value={template}
        error={templateError}
        onValueChange={(next) => {
          // A template that cannot be seeded is refused: the choice stays as it was
          // and the field says why.
          const seed = seedAttachment(
            next,
            templates.find((t) => t.name === next),
          );
          if (typeof seed === 'string') {
            setTemplateError(seed);
            return;
          }
          setTemplateError(undefined);
          setTemplate(next);
          setPath(next);
          setParams(seed.params);
          setDeclarations(seed.declarations);
        }}
      />
      <Field
        label="Attachment path"
        description="Where the template's fragment composes into the document."
      >
        <Select
          value={path}
          onValueChange={setPath}
          aria-label="Attachment path"
          options={pathOptions}
        />
      </Field>
      {declaresAnything(paramSchema) ? (
        <Field label="Parameters" group>
          <SchemaForm
            key={template}
            schema={paramSchema}
            value={params}
            onChange={setParams}
            errors={paramErrors}
          />
        </Field>
      ) : null}
      {selected !== undefined && declaresAnything(declSchema) ? (
        <Field label="Declarations" group>
          <SchemaForm
            key={template}
            schema={declSchema}
            value={declarations}
            onChange={setDeclarations}
          />
        </Field>
      ) : null}
      <MigrationProgramSection migration={migration} input="document" />
    </FormDialog>
  );
}
