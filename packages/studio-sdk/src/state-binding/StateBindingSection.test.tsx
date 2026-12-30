import type { StateBinding } from '@tai42/api-client';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FULL_PROJECTION, writeSession } from '../hooks/test-write-session';
import { StateBindingSection } from './StateBindingSection';

describe('StateBindingSection', () => {
  it('is collapsed by default and expands on the toggle', async () => {
    const user = userEvent.setup();
    render(
      <StateBindingSection
        inputInjections
        outcomeOnlyOnTurn={false}
        value={null}
        onChange={vi.fn()}
        statesCatalog={[]}
        templatesCatalog={[]}
      />,
    );
    const toggle = screen.getByRole('button', { name: 'Bind state (optional)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('No state bound')).not.toBeInTheDocument();
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('No state bound')).toBeInTheDocument();
  });

  it('opens expanded when a binding already exists', () => {
    render(
      <StateBindingSection
        inputInjections
        outcomeOnlyOnTurn={false}
        value={{
          states: [
            {
              state: 'counters',
              templates: [],
              subject_expr: { content: '.id' },
              scope_expr: null,
              input_injections: [],
              updates: [],
            },
          ],
        }}
        onChange={vi.fn()}
        statesCatalog={[{ name: 'counters', owner: FULL_PROJECTION.user_id }]}
        templatesCatalog={[]}
      />,
      { wrapper: writeSession({}) },
    );
    expect(screen.getByRole('button', { name: 'Bind state (optional)' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  describe('folded and opened again', () => {
    const TALLY = {
      name: 'tally',
      templateJq: [{ name: 'bump', purpose: 'update' as const, params: ['total', 'note'] }],
    };
    const STORED: StateBinding = {
      states: [
        {
          state: 'counters',
          templates: ['tally'],
          subject_expr: null,
          scope_expr: null,
          input_injections: [],
          updates: [
            {
              template_jq: 'bump',
              jq: null,
              adapter: { content: '{ total: (1), note: ("sent") }' },
              op_id: null,
              on: 'result',
            },
          ],
        },
      ],
    };

    function openSection() {
      let latest: StateBinding | null = STORED;
      let set: (value: StateBinding | null) => void;
      function Door() {
        const [value, setValue] = useState<StateBinding | null>(STORED);
        latest = value;
        set = setValue;
        return (
          <StateBindingSection
            inputInjections
            outcomeOnlyOnTurn={false}
            value={value}
            onChange={setValue}
            statesCatalog={[
              {
                name: 'counters',
                owner: FULL_PROJECTION.user_id,
                attachments: { status: 'ready', templates: [TALLY] },
              },
            ]}
            templatesCatalog={[TALLY]}
          />
        );
      }
      render(<Door />, { wrapper: writeSession({}) });
      return {
        latest: () => latest,
        set: (value: StateBinding | null) => {
          act(() => {
            set(value);
          });
        },
      };
    }

    const toggle = () => screen.getByRole('button', { name: 'Bind state (optional)' });

    it('keeps an unfinished mapping, stored as no adapter', async () => {
      const user = userEvent.setup();
      const door = openSection();
      await user.clear(screen.getByLabelText('Literal for total'));
      await user.click(toggle());
      expect(screen.queryByRole('button', { name: 'Attach a state' })).toBeNull();
      await user.click(toggle());
      expect(screen.getByLabelText('Literal for total')).toHaveValue('');
      expect(screen.getByLabelText('Literal for note')).toHaveValue('"sent"');
      expect(door.latest()?.states[0]?.updates[0]?.adapter).toBeNull();
    });

    it('starts clean with the next binding once the door cleared the last one', async () => {
      const user = userEvent.setup();
      const door = openSection();
      await user.clear(screen.getByLabelText('Literal for total'));
      await user.click(toggle());
      door.set(null);
      await user.click(toggle());
      expect(screen.getByText('No state bound')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Attach a state' }));
      await user.click(screen.getByRole('combobox', { name: 'State' }));
      await user.click(await screen.findByRole('option', { name: 'counters' }));
      await user.click(screen.getByRole('checkbox', { name: 'tally' }));
      await user.click(screen.getByRole('button', { name: 'Add update' }));
      expect(door.latest()?.states[0]?.updates[0]?.adapter).toEqual({
        content: '{ total: (.), note: (.) }',
      });
      expect(screen.queryByLabelText('Literal for total')).toBeNull();
    });
  });
});
