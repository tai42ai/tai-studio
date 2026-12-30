/**
 * A form whose host keeps its value as JSON text, so every change comes back as an equal
 * copy, never the object a field emitted. `owner` is what another owner of the value makes
 * of each change before it comes back.
 */
import { render, screen } from '@testing-library/react';
import { type ReactNode, StrictMode, useState } from 'react';

import { FormReadyHost } from '../testing';
import { SchemaForm } from './SchemaForm';
import type { JsonSchema } from './types';

type Owner = (value: Record<string, unknown>) => Record<string, unknown>;

/** A form of one field `f` beside a plain text field. */
export const besideText = (f: JsonSchema): JsonSchema => ({
  type: 'object',
  properties: { f, other: { type: 'string', title: 'Other' } },
});

export const LIST_FORM = besideText({ type: 'array', items: { type: 'string' } });
export const MAP_FORM = besideText({
  type: 'object',
  additionalProperties: { type: 'string', title: 'Text' },
});

function JsonTextHost({
  schema,
  initial,
  owner,
}: {
  readonly schema: JsonSchema;
  readonly initial: unknown;
  readonly owner: Owner;
}): ReactNode {
  const [text, setText] = useState(() => JSON.stringify(initial));
  return (
    <>
      <FormReadyHost>
        <SchemaForm
          schema={schema}
          value={JSON.parse(text) as unknown}
          onChange={(next) => {
            setText(JSON.stringify(owner(next as Record<string, unknown>)));
          }}
        />
      </FormReadyHost>
      <output data-testid="text">{text}</output>
    </>
  );
}

/** Mount the form over `f`; the returned call reads the field's value from the host's text. */
export function renderOverJsonText(
  schema: JsonSchema,
  f: unknown,
  owner: Owner = (value) => value,
): () => unknown {
  render(
    <StrictMode>
      <JsonTextHost schema={schema} initial={{ f }} owner={owner} />
    </StrictMode>,
  );
  return () => (JSON.parse(screen.getByTestId('text').textContent) as { f?: unknown }).f;
}
