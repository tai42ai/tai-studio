import { ExpressionFieldContext, type ExpressionFieldProps } from '@tai42/studio-sdk';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { type MigrationInput, MigrationProgramSection } from './MigrationProgramSection';

describe('MigrationProgramSection', () => {
  it.each<[MigrationInput, string[]]>([
    ['document', ['subject']],
    ['template-subtree', ['subject', 'parameters', 'declarations']],
  ])('hands the jq editor the variables a %s program reads', (input, names) => {
    const Door = vi.fn((_props: ExpressionFieldProps) => null);
    const migration = {
      program: '.',
      setProgram: vi.fn(),
      open: true,
      setOpen: vi.fn(),
      refused: null,
      run: vi.fn(),
    };
    render(
      <ExpressionFieldContext.Provider value={Door}>
        <MigrationProgramSection migration={migration} input={input} />
      </ExpressionFieldContext.Provider>,
    );
    const shape = Door.mock.calls[0]?.[0].shape;
    expect(shape?.variables?.map((variable) => variable.name)).toEqual(names);
  });
});
