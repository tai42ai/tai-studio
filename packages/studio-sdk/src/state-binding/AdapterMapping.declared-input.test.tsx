/** The mapping form when the update's declared input is not what the stored adapter maps. */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { AdapterMapping } from './AdapterMapping';

const PASSTHROUGH = 'This update runs with the run input as its input.';

/** The form over a host that stores each report, its declared input changeable while open. */
function openMapping(initial: string, declaredInput: readonly string[]) {
  let stored: string | null = initial;
  let reports = 0;
  function Host({ declared }: { readonly declared: readonly string[] }) {
    const [value, setValue] = useState(initial);
    return (
      <AdapterMapping
        declaredInput={declared}
        value={value}
        onChange={(next) => {
          stored = next;
          reports += 1;
          setValue(next ?? '');
        }}
      />
    );
  }
  const view = render(<Host declared={declaredInput} />);
  return {
    stored: () => stored,
    reports: () => reports,
    declare: (declared: readonly string[]) => {
      view.rerender(<Host declared={declared} />);
    },
  };
}

const row = (key: string) => within(screen.getByTestId(`adapter-row-${key}`));
const fieldPath = (key: string) => row(key).getByRole('textbox', { name: 'Field path' });
const shownKeys = () =>
  screen.queryAllByTestId(/^adapter-row-/).map((element) => element.dataset.testid);

describe('AdapterMapping — an input gained under the open form', () => {
  it('shows and stores the new input at once, and keeps it through an edit', async () => {
    const user = userEvent.setup();
    const form = openMapping('{ total: (.a) }', ['total']);
    form.declare(['total', 'unit']);
    expect(shownKeys()).toEqual(['adapter-row-total', 'adapter-row-unit']);
    expect(form.stored()).toBe('{ total: (.a), unit: (.) }');
    await user.type(fieldPath('total'), 'x');
    expect(form.stored()).toBe('{ total: (.ax), unit: (.) }');
  });

  it('keeps a half-typed row beside the new input', async () => {
    const user = userEvent.setup();
    const form = openMapping('{ total: (.a), other: (1) }', ['total', 'other']);
    const literal = screen.getByRole('textbox', { name: 'Literal for other' });
    await user.clear(literal);
    form.declare(['total', 'other', 'unit']);
    expect(form.stored()).toBeNull();
    expect(fieldPath('total')).toHaveValue('a');
    await user.type(literal, '2');
    expect(form.stored()).toBe('{ total: (.a), other: (2), unit: (.) }');
  });

  it('follows a new input that is renamed before it is touched', () => {
    const form = openMapping('{ total: (.a) }', ['total']);
    form.declare(['total', 'size']);
    form.declare(['total', 'kind']);
    expect(shownKeys()).toEqual(['adapter-row-total', 'adapter-row-kind']);
    expect(form.stored()).toBe('{ total: (.a), kind: (.) }');
  });

  it('leaves a stored adapter that already maps the declared input byte for byte', () => {
    const form = openMapping('{total:(.a),unit:(.u)}', ['total']);
    form.declare(['total', 'unit']);
    expect(form.reports()).toBe(0);
  });
});

describe('AdapterMapping — a key the update does not declare', () => {
  it.each([
    ['in an open form', ['total', 'unit']],
    ['in a fresh form', ['total', 'size']],
  ])('says a renamed input is refused and takes its row out, %s', async (_form, openedOn) => {
    const user = userEvent.setup();
    const form = openMapping('{ total: (.a), unit: (.u) }', openedOn);
    form.declare(['total', 'size']);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(row('unit').getByRole('alert')).toHaveTextContent(
      /^This template jq does not declare unit, and a run whose adapter writes it is refused\. Remove this row\.$/,
    );
    expect(form.stored()).toBe('{ total: (.a), unit: (.u), size: (.) }');

    await user.click(screen.getByRole('button', { name: 'Remove unit' }));
    expect(shownKeys()).toEqual(['adapter-row-total', 'adapter-row-size']);
    expect(form.stored()).toBe('{ total: (.a), size: (.) }');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.body).not.toHaveFocus();
  });

  it('keeps the row editable', async () => {
    const user = userEvent.setup();
    const form = openMapping('{ total: (.a), unit: (.u) }', ['total']);
    await user.type(fieldPath('unit'), 'x');
    expect(form.stored()).toBe('{ total: (.a), unit: (.ux) }');
  });

  it('offers no remove on a declared key', () => {
    openMapping('{ total: (.a) }', ['total']);
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('AdapterMapping — an update that declares no input', () => {
  it('shows the stored adapter as jq when every input is lost under the open form', async () => {
    const user = userEvent.setup();
    const form = openMapping('{ total: (.a) }', ['total']);
    form.declare([]);
    expect(screen.queryByText(PASSTHROUGH)).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Adapter' })).toHaveValue('{ total: (.a) }');
    await user.click(screen.getByRole('button', { name: 'Use run input' }));
    expect(form.stored()).toBeNull();
    expect(screen.getByText(PASSTHROUGH)).toBeInTheDocument();
  });

  it.each([
    ['opened without inputs', []],
    ['that lost its inputs while open', ['total']],
  ])('keeps the jq box while it is cleared, on a form %s', async (_form, openedOn) => {
    const user = userEvent.setup();
    const form = openMapping('{ total: (.a) }', openedOn);
    form.declare([]);
    await user.clear(screen.getByRole('textbox', { name: 'Adapter' }));
    expect(form.stored()).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Adapter' })).toHaveFocus();
  });

  it('keeps jq edited meanwhile when the inputs come back', async () => {
    const user = userEvent.setup();
    const form = openMapping('{ total: (.a) }', ['total']);
    form.declare([]);
    const box = screen.getByRole('textbox', { name: 'Adapter' });
    await user.clear(box);
    await user.type(box, '.other');
    form.declare(['total']);
    expect(form.stored()).toBe('.other');
    expect(screen.getByRole('textbox', { name: 'Adapter' })).toHaveValue('.other');
  });
});
