/**
 * The attach form: pick a template (only those not yet attached), set its parameter and
 * up-front declaration values, and place it at the root or under its own name. The platform's
 * answer to the attach as the form holds it stands under the place. Declarations can also be
 * edited later on the attachment. An attach that narrows the schema over stored records takes
 * a migration program.
 */
import type { StateAttachBody, StateAttached, StateTemplateListItem } from '@tai42/api-client';
import {
  errorMessage,
  ErrorState,
  Field,
  FormDialog,
  FormReadyScope,
  SchemaForm,
  Select,
  useApi,
  useFormReadiness,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, type UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { AttachParameters } from './AttachParameters';
import { MigrationProgramSection } from './MigrationProgramSection';
import { declaresAnything } from './stateTemplateSchemas';
import { type AttachAnswer, useAttachCheck } from './useAttachCheck';
import { type Place, useAttachForm } from './useAttachForm';
import { useMigrationProgram } from './useMigrationProgram';

const ATTACH = 'attach template';

export interface AttachTemplateDialogProps {
  readonly stateName: string;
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

/** The platform's answer under the place: its refusal, or a failed ask with Retry. */
function AttachAnswerLine({ answer }: { readonly answer: AttachAnswer }): ReactNode {
  if (answer === null) return null;
  return (
    <ErrorState
      message={answer.message}
      onRetry={answer.kind === 'failed' ? answer.retry : undefined}
    />
  );
}

export function AttachTemplateDialog({
  stateName,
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
  const form = useAttachForm(templates);
  const { template, selected, declSchema, body } = form;
  const readiness = useFormReadiness();
  const admitted = form.valid && readiness.ready;
  const answer = useAttachCheck({ state: stateName, template, body, admitted });

  const available = templates.filter((t) => !attachedTemplates.includes(t.name));

  const attachMutation = useMutation({
    mutationFn: (sent: { readonly template: string; readonly body: StateAttachBody }) =>
      api.attachStateTemplate(stateName, sent.template, sent.body),
    onError: (error, sent) => {
      onFailed({ error, scope: ATTACH, about: `${ATTACH} ${sent.template} to ${stateName}` });
    },
  });

  const onSubmit = async (): Promise<void> => {
    onAttempt();
    const attached = await migration.run((program) =>
      attachMutation.mutateAsync({ template, body: { ...body, migration: program } }),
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
      submitDisabled={!admitted || answer?.kind === 'refused'}
      onSubmit={onSubmit}
      onClose={onClose}
      failureShownInBody={(error) => api.stateMigrationRefusalFromError(error) !== null}
    >
      <TemplateChoiceField
        catalog={catalog}
        available={available}
        value={template}
        error={form.templateError}
        onValueChange={form.choose}
      />
      <FormReadyScope value={readiness.hold}>
        {selected !== undefined && Object.keys(selected.parameters).length > 0 ? (
          <AttachParameters
            template={selected}
            schema={form.paramSchema}
            values={form.parameters}
            errors={form.paramErrors}
            onChange={form.setParams}
            onUseDefault={form.setUseDefault}
          />
        ) : null}
        {declaresAnything(declSchema) ? (
          <Field label="Declarations" group>
            <SchemaForm
              key={template}
              schema={declSchema}
              value={form.declarations}
              onChange={form.setDeclarations}
              errors={form.declErrors}
            />
          </Field>
        ) : null}
      </FormReadyScope>
      <Field
        label="Attachment path"
        description="Where the template's fragment composes into the document."
      >
        <Select
          value={form.place}
          onValueChange={(next) => {
            form.setPlace(next as Place);
          }}
          aria-label="Attachment path"
          options={[
            { value: 'root', label: '(root)' },
            ...(template === '' ? [] : [{ value: 'own-name', label: template }]),
          ]}
        />
      </Field>
      <AttachAnswerLine answer={answer} />
      <MigrationProgramSection migration={migration} input="document" />
    </FormDialog>
  );
}
