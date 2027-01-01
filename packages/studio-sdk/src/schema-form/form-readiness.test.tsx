import { act, fireEvent, render, screen } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FormReadyScope, useFormReadiness, useFormReadyHold } from './form-readiness';
import { SchemaForm } from './SchemaForm';
import type { JsonSchema } from './types';

function Holder({ ready }: { readonly ready: boolean }) {
  useFormReadyHold(ready);
  return null;
}

let setHolders: (ready: readonly boolean[]) => void = () => undefined;

function Host() {
  const readiness = useFormReadiness();
  const [holders, set] = useState<readonly boolean[]>([]);
  useEffect(() => {
    setHolders = set;
  }, []);
  return (
    <>
      <FormReadyScope value={readiness.hold}>
        {holders.map((ready, index) => (
          <Holder key={String(index)} ready={ready} />
        ))}
      </FormReadyScope>
      <output>{readiness.ready ? 'ready' : 'not ready'}</output>
    </>
  );
}

const reading = (): string => screen.getByRole('status').textContent;

describe('useFormReadiness', () => {
  it('reads ready until a field in its scope holds it, and again once every hold is released', () => {
    render(<Host />);
    expect(reading()).toBe('ready');
    act(() => {
      setHolders([true, false]);
    });
    expect(reading()).toBe('not ready');
    act(() => {
      setHolders([false, false]);
    });
    expect(reading()).toBe('not ready');
    act(() => {
      setHolders([true, false]);
    });
    expect(reading()).toBe('not ready');
    act(() => {
      setHolders([true, true]);
    });
    expect(reading()).toBe('ready');
  });

  it('releases the hold of a field that leaves', () => {
    render(<Host />);
    act(() => {
      setHolders([false]);
    });
    expect(reading()).toBe('not ready');
    act(() => {
      setHolders([]);
    });
    expect(reading()).toBe('ready');
  });
});

describe('useFormReadyHold', () => {
  it.each([true, false])('throws outside every scope, ready %s', (ready) => {
    // React reports the throw to the console too.
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Holder ready={ready} />)).toThrow(/outside every FormReadyScope/);
    consoleError.mockRestore();
  });
});

describe('a JSON field and the form around it', () => {
  const schema: JsonSchema = {
    type: 'object',
    properties: { config: { type: 'object', title: 'Config' } },
  };

  function JsonHost({ shown }: { readonly shown: boolean }) {
    const readiness = useFormReadiness();
    const [value, setValue] = useState<unknown>({ config: { a: 1 } });
    return (
      <>
        <FormReadyScope value={readiness.hold}>
          {shown ? <SchemaForm schema={schema} value={value} onChange={setValue} /> : null}
        </FormReadyScope>
        <output>{readiness.ready ? 'ready' : 'not ready'}</output>
      </>
    );
  }

  const type = (text: string): void => {
    fireEvent.change(screen.getByRole('textbox', { name: 'Config JSON' }), {
      target: { value: text },
    });
  };

  it('holds it while the text is refused, and frees it once repaired or emptied', () => {
    render(<JsonHost shown />);
    expect(reading()).toBe('ready');
    type('{"a": 2');
    expect(reading()).toBe('not ready');
    type('{"a": 2}');
    expect(reading()).toBe('ready');
    type('[1]');
    expect(reading()).toBe('not ready');
    type('');
    expect(reading()).toBe('ready');
  });

  it('frees it when the field leaves with a refused text', () => {
    const view = render(<JsonHost shown />);
    type('{"a": 2');
    expect(reading()).toBe('not ready');
    view.rerender(<JsonHost shown={false} />);
    expect(reading()).toBe('ready');
  });
});
