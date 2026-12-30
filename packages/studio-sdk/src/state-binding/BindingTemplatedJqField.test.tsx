import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ExpressionFieldContext, type ExpressionFieldProps } from '../schema-form';
import type { TemplateJqSuggestion } from './BindingJqField';
import { BindingTemplatedJqField } from './BindingTemplatedJqField';

const CURRENT: TemplateJqSuggestion = {
  ref: 'tally.current',
  purpose: 'input',
  callName: 'tally__current',
};

describe('BindingTemplatedJqField, disabled', () => {
  it('takes no typing and no insert', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <BindingTemplatedJqField
        label="Subject"
        value={{ content: '.id' }}
        onChange={onChange}
        suggestions={[CURRENT]}
        disabled
      />,
    );
    const box = screen.getByRole('textbox', { name: 'Subject' });
    const insert = screen.getByRole('button', { name: 'tjq_tally__current({})' });

    await user.type(box, ' + 1');
    await user.click(insert);

    expect(onChange).not.toHaveBeenCalled();
    expect(box).toBeDisabled();
    expect(insert).toBeDisabled();
  });

  it('hands the injected expression editor readOnly', () => {
    const Door = vi.fn((_props: ExpressionFieldProps) => null);
    render(
      <ExpressionFieldContext.Provider value={Door}>
        <BindingTemplatedJqField
          label="Subject"
          value={{ content: '.id' }}
          onChange={vi.fn()}
          suggestions={[CURRENT]}
          disabled
        />
      </ExpressionFieldContext.Provider>,
    );
    expect(Door.mock.lastCall?.[0]).toMatchObject({ label: 'Subject', readOnly: true });
    expect(screen.getByRole('button', { name: 'tjq_tally__current({})' })).toBeDisabled();
  });
});
