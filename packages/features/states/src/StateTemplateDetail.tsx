/**
 * The state-template screen — a READ-ONLY view of one uploaded state-template
 * document (`GET /api/state-templates/{name}`), over two tabs:
 *
 *  - Template: the fields (`schema`) as a read-only tree — or, when the fragment schema is
 *    a template, that template read-only — the write policies (`regimes`) as a table, the
 *    read policy (`reads`) with what it allows, the check jq behind a disclosure, the
 *    parameters as a table, and whether writes are traced.
 *  - Jq: every template jq by name, purpose, description, and its declared
 *    params / writes, each with its jq behind a disclosure.
 *
 * The document is uploaded whole by `tai state-templates put`; this screen never
 * edits it. Its head carries whom the template is shared with and its owner's `Share…`.
 */
import type {
  StateRegimeRule,
  StateTemplateDocument,
  StateTemplateParameter,
  TemplatedText,
  TemplateJq,
} from '@tai42/api-client';
import {
  Badge,
  CodeBlock,
  EmptyState,
  errorMessage,
  ErrorState,
  JsonTree,
  TableFrame,
  Tabs,
  TD,
  TR,
  useApi,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { stateTemplateDetailKey, stateTemplatesKey } from './keys';
import { RecordHeader } from './RecordHeader';
import { RecordPane } from './RecordPane';
import { schemaTemplate } from './SchemaField';
import { TemplatedSchema } from './TemplatedSchema';
import { useRegisterStatesRead, useRegisterStatesRecordRead } from './useRegisterStatesRead';

/** The check a template declares, read from `declarations.check`; `null` when absent. */
function checkBody(document: StateTemplateDocument): TemplatedText | null {
  return document.declarations?.check ?? null;
}

/** A regime rule's path, its segments joined; the root rule (an empty path) reads "(root)". */
function regimePath(rule: StateRegimeRule): string {
  return rule.path.length > 0 ? rule.path.join(' / ') : '(root)';
}

/** A parameter's default as JSON, or "—" when the parameter declares none. */
function parameterDefault(parameter: StateTemplateParameter): string {
  return 'default' in parameter ? JSON.stringify(parameter.default) : '—';
}

/**
 * A read-only view of one templated-text jq program: an inline body opens in a
 * keyboard-native "Show jq" disclosure; a stored body names the template id it renders
 * from (there is no inline text to reveal).
 */
function ShowJq({ label, jq }: { readonly label: string; readonly jq: TemplatedText }): ReactNode {
  if (jq.id !== undefined) {
    return (
      <p style={{ margin: 0 }}>
        Stored template: <code style={{ fontFamily: 'var(--tai-font-mono)' }}>{jq.id}</code>
      </p>
    );
  }
  return (
    <details>
      <summary aria-label={label} style={{ cursor: 'pointer' }}>
        Show jq
      </summary>
      <CodeBlock code={jq.content ?? ''} language="jq" />
    </details>
  );
}

function Chips({ items }: { readonly items: readonly string[] }): ReactNode {
  if (items.length === 0) return <>—</>;
  return (
    <span style={{ display: 'inline-flex', gap: 'var(--tai-space-1)', flexWrap: 'wrap' }}>
      {items.map((item) => (
        <Badge key={item} variant="neutral">
          {item}
        </Badge>
      ))}
    </span>
  );
}

/**
 * The template's fragment schema, served as the `TemplatedText | dict` union. A templated one
 * shows its source and render parameters read-only with a note that the schema is rendered
 * from it (a state template serves no resolved schema); an inline dict shows its fields.
 */
function SchemaSection({
  schema,
}: {
  readonly schema: StateTemplateDocument['schema'];
}): ReactNode {
  const template = schemaTemplate(schema);

  if (template !== null) {
    return (
      <section style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
        <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>Fields</h3>
        <TemplatedSchema template={template} />
        <p
          style={{
            margin: 0,
            fontSize: 'var(--tai-text-sm)',
            color: 'var(--tai-color-text-muted)',
          }}
        >
          The schema is rendered from this template.
        </p>
      </section>
    );
  }
  if (schema === undefined || Object.keys(schema).length === 0) return null;
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
      <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>Fields</h3>
      <JsonTree data={schema} label="Fields" />
    </section>
  );
}

const READS_EXPLANATION: Record<StateTemplateDocument['reads'], string> = {
  programs:
    "Only this template's own programs read and change its records. A binding with a custom injection or update jq on a state that holds this template is refused.",
  free: "Any jq may read this template's records, a binding's custom injection and update jq included.",
};

function TemplateTab({ document }: { readonly document: StateTemplateDocument }): ReactNode {
  const regimes = document.regimes;
  const parameters = document.parameters;
  const check = checkBody(document);
  const parameterEntries = Object.entries(parameters);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-5)' }}>
      <SchemaSection schema={document.schema} />

      {regimes.length > 0 ? (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
          <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>Write policies</h3>
          <TableFrame label="Write policies" columns={['Path', 'Regime']}>
            {regimes.map((rule, index) => (
              <TR key={`${regimePath(rule)}:${String(index)}`}>
                <TD style={{ fontFamily: 'var(--tai-font-mono)' }}>{regimePath(rule)}</TD>
                <TD>{rule.regime}</TD>
              </TR>
            ))}
          </TableFrame>
        </section>
      ) : null}

      <section style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
        <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>Read policy</h3>
        <p style={{ margin: 0 }} data-testid="template-reads">
          Reads: <code>{document.reads}</code>
        </p>
        <p
          style={{
            margin: 0,
            fontSize: 'var(--tai-text-sm)',
            color: 'var(--tai-color-text-muted)',
          }}
        >
          {READS_EXPLANATION[document.reads]}
        </p>
      </section>

      {check !== null ? (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
          <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>Check</h3>
          <ShowJq label="Show jq for the check" jq={check} />
        </section>
      ) : null}

      {parameterEntries.length > 0 ? (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
          <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>Parameters</h3>
          <TableFrame label="Parameters" columns={['Name', 'Schema', 'Default']}>
            {parameterEntries.map(([name, parameter]) => (
              <TR key={name}>
                <TD style={{ fontFamily: 'var(--tai-font-mono)' }}>{name}</TD>
                <TD style={{ fontFamily: 'var(--tai-font-mono)' }}>
                  {JSON.stringify(parameter.schema)}
                </TD>
                <TD style={{ fontFamily: 'var(--tai-font-mono)' }}>
                  {parameterDefault(parameter)}
                </TD>
              </TR>
            ))}
          </TableFrame>
        </section>
      ) : null}

      <p style={{ margin: 0 }} data-testid="template-trace">
        Trace writes: {document.trace?.enabled === true ? 'On' : 'Off'}
      </p>
    </div>
  );
}

function JqTab({ document }: { readonly document: StateTemplateDocument }): ReactNode {
  const templateJq = document.template_jq;
  const entries: [string, TemplateJq][] = templateJq === null ? [] : Object.entries(templateJq);

  if (entries.length === 0) {
    return (
      <EmptyState title="No template jq" description="This template declares no template jq." />
    );
  }

  return (
    <TableFrame
      label="Template jq"
      columns={['Name', 'Purpose', 'Description', 'Params / Writes', 'Jq']}
    >
      {entries.map(([name, jq]) => (
        <TR key={name}>
          <TD style={{ fontFamily: 'var(--tai-font-mono)' }}>{name}</TD>
          <TD>
            <Badge variant={jq.purpose === 'input' ? 'primary' : 'neutral'}>{jq.purpose}</Badge>
          </TD>
          <TD>{jq.description || '—'}</TD>
          <TD>
            {jq.purpose === 'input' ? (
              <Chips items={jq.params} />
            ) : (
              <Chips items={jq.writes.map((path) => path.join('.'))} />
            )}
          </TD>
          <TD>
            <ShowJq label={`Show jq for ${name}`} jq={jq.jq} />
          </TD>
        </TR>
      ))}
    </TableFrame>
  );
}

export function StateTemplateDetail({
  name,
  writeEnds,
}: {
  readonly name: string;
  /** The page's write line, told of a refused share once its dialog is gone. */
  readonly writeEnds: WriteLineEnds;
}): ReactNode {
  const api = useApi();
  const query = useQuery({
    queryKey: stateTemplateDetailKey(name),
    queryFn: ({ signal }) => api.getStateTemplate(name, signal),
  });

  // The document's read says nothing of whose the template is: the catalog's row does.
  const catalogQuery = useQuery({
    queryKey: stateTemplatesKey,
    queryFn: ({ signal }) => api.listStateTemplates(signal),
  });

  useRegisterStatesRecordRead(query);
  useRegisterStatesRead(catalogQuery);

  return (
    <RecordPane
      noun="template"
      name={name}
      query={query}
      failure="Couldn't load this template."
      testId="state-template-detail"
    >
      {({ document }) => (
        <>
          <RecordHeader
            kind="state template"
            name={document.name}
            description={document.description}
            record={catalogQuery.data?.find((template) => template.name === name)}
            writeEnds={writeEnds}
          >
            {catalogQuery.isLoadingError ? (
              <ErrorState
                message={errorMessage(catalogQuery.error)}
                onRetry={() => void catalogQuery.refetch()}
              />
            ) : null}
          </RecordHeader>

          <Tabs
            items={[
              {
                value: 'template',
                label: 'Template',
                content: <TemplateTab document={document} />,
              },
              { value: 'jq', label: 'Jq', content: <JqTab document={document} /> },
            ]}
            defaultValue="template"
          />
        </>
      )}
    </RecordPane>
  );
}
