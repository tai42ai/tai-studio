import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { FormReadyScope, useFormReadiness } from './form-readiness';
import { SchemaForm } from './SchemaForm';
import type { JsonSchema } from './types';

const schema: JsonSchema = {
  type: 'object',
  properties: { config: { type: 'object', title: 'Config' } },
};

function Host({ onChange }: { readonly onChange: (value: unknown) => void }) {
  const readiness = useFormReadiness();
  return (
    <>
      <FormReadyScope value={readiness.hold}>
        <SchemaForm schema={schema} value={{}} onChange={onChange} />
      </FormReadyScope>
      <output>{readiness.ready ? 'ready' : 'not ready'}</output>
    </>
  );
}

it('refuses a number that cannot be held exactly, naming it, and takes its digits as text', () => {
  const onChange = vi.fn();
  render(<Host onChange={onChange} />);
  const box = screen.getByRole('textbox', { name: 'Config JSON' });

  fireEvent.change(box, { target: { value: '{"id": 123456789012345678}' } });
  expect(screen.getByRole('alert')).toHaveTextContent(
    'The number 123456789012345678 cannot be kept exactly, so another one would be sent.',
  );
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.getByRole('status')).toHaveTextContent('not ready');

  fireEvent.change(box, { target: { value: '{"id": "123456789012345678"}' } });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(onChange).toHaveBeenCalledExactlyOnceWith({ config: { id: '123456789012345678' } });
  expect(screen.getByRole('status')).toHaveTextContent(/^ready$/);
});
