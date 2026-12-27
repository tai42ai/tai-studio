import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ConfirmDialog } from './confirm-dialog';
import { Tabs } from './tabs';

const ITEMS = [
  { value: 'one', label: 'One', content: <p>first panel</p> },
  { value: 'two', label: 'Two', content: <p>second panel</p> },
];

describe('Tabs', () => {
  it('renders a tablist and shows the first panel by default', () => {
    render(<Tabs items={ITEMS} />);
    expect(screen.getByRole('tablist')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'One' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('first panel')).toBeInTheDocument();
    expect(screen.queryByText('second panel')).not.toBeInTheDocument();
  });

  it('clicking a tab switches the visible panel', async () => {
    const user = userEvent.setup();
    render(<Tabs items={ITEMS} />);
    await user.click(screen.getByRole('tab', { name: 'Two' }));
    expect(screen.getByRole('tab', { name: 'Two' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('second panel')).toBeInTheDocument();
  });

  it('carries the design-system classes and marks the active tab with data-state', async () => {
    const user = userEvent.setup();
    render(<Tabs items={ITEMS} />);

    expect(screen.getByRole('tablist')).toHaveClass('tai-tablist');
    const first = screen.getByRole('tab', { name: 'One' });
    const second = screen.getByRole('tab', { name: 'Two' });
    expect(first).toHaveClass('tai-tab');
    expect(second).toHaveClass('tai-tab');

    // The active-tab styling is keyed off data-state, not off an inline style.
    expect(first).toHaveAttribute('data-state', 'active');
    expect(second).toHaveAttribute('data-state', 'inactive');
    expect(screen.getByRole('tabpanel')).toHaveClass('tai-tabpanel');

    await user.click(second);
    expect(screen.getByRole('tab', { name: 'Two' })).toHaveAttribute('data-state', 'active');
    expect(screen.getByRole('tab', { name: 'One' })).toHaveAttribute('data-state', 'inactive');
  });

  it('disables a tab that declares it', () => {
    render(
      <Tabs
        items={[...ITEMS, { value: 'three', label: 'Three', content: null, disabled: true }]}
      />,
    );
    expect(screen.getByRole('tab', { name: 'Three' })).toBeDisabled();
  });

  it('renders its tabs on the tab class with the first panel showing', () => {
    render(<Tabs items={ITEMS} />);
    const tab = screen.getByRole('tab', { name: 'One' });
    expect(tab).toHaveAccessibleName('One');
    expect(tab).toHaveClass('tai-tab');
    expect(screen.getByText('first panel')).toBeInTheDocument();
  });

  describe('a switch that asks first', () => {
    function AskingTabs({ onAnswer }: { readonly onAnswer: (answer: string) => void }) {
      const [value, setValue] = useState('one');
      const [asked, setAsked] = useState<string | null>(null);
      return (
        <>
          <Tabs items={ITEMS} value={value} onValueChange={setAsked} activationMode="manual" />
          {asked !== null ? (
            <ConfirmDialog
              title="Switch tab?"
              confirmLabel="Switch"
              pendingLabel="Switching"
              isPending={false}
              onConfirm={() => {
                onAnswer('confirm');
                setValue(asked);
                setAsked(null);
              }}
              onClose={() => {
                onAnswer('close');
                setAsked(null);
              }}
            >
              <p>This clears the first panel.</p>
            </ConfirmDialog>
          ) : null}
        </>
      );
    }

    it('Enter on the other tab opens the question and leaves it unanswered', async () => {
      const user = userEvent.setup();
      const onAnswer = vi.fn();
      render(<AskingTabs onAnswer={onAnswer} />);
      await user.tab();
      await user.keyboard('{ArrowRight}');
      expect(screen.getByRole('tab', { name: 'Two' })).toHaveFocus();
      expect(screen.queryByRole('dialog')).toBeNull();

      await user.keyboard('{Enter}');
      expect(screen.getByRole('dialog', { name: 'Switch tab?' })).toBeInTheDocument();
      expect(onAnswer).not.toHaveBeenCalled();
    });

    it('takes the answer from the keyboard once the question is open', async () => {
      const user = userEvent.setup();
      const onAnswer = vi.fn();
      render(<AskingTabs onAnswer={onAnswer} />);
      await user.tab();
      await user.keyboard('{ArrowRight}{Enter}');
      await user.tab();
      expect(screen.getByRole('button', { name: 'Switch' })).toHaveFocus();
      await user.keyboard('{Enter}');
      expect(onAnswer.mock.calls).toEqual([['confirm']]);
      expect(screen.getByText('second panel')).toBeInTheDocument();
    });
  });
});
