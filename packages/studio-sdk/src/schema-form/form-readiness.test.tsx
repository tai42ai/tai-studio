import { act, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { FormReadyScope, useFormReadiness, useFormReadyHold } from './form-readiness';

function Holder({ ready }: { readonly ready: boolean }) {
  useFormReadyHold(ready);
  return null;
}

let setHolders: (ready: readonly boolean[]) => void = () => undefined;

function Host() {
  const readiness = useFormReadiness();
  const [holders, set] = useState<readonly boolean[]>([]);
  setHolders = set;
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
