import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { TextInput } from './inputs';
import { Popover } from './popover';
import { Button } from './primitives';

function Host() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Popover
        label="Rename Acme"
        open={open}
        onOpenChange={setOpen}
        trigger={<button type="button">Rename</button>}
      >
        <TextInput aria-label="Name" />
      </Popover>
      <Button>Elsewhere</Button>
    </>
  );
}

async function openPopover() {
  const user = userEvent.setup();
  render(<Host />);
  const trigger = screen.getByRole('button', { name: 'Rename' });
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.click(trigger);
  return { user, trigger, surface: screen.getByRole('dialog', { name: 'Rename Acme' }) };
}

describe('Popover', () => {
  it('opens from its trigger as a dialog named by its label, with focus in its content', async () => {
    const { trigger, surface } = await openPopover();
    expect(surface).toHaveClass('tai-popover');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus();
  });

  it('closes on Escape with focus back on the trigger', async () => {
    const { user, trigger } = await openPopover();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('closes on a press outside', async () => {
    const { user } = await openPopover();
    await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('refuses a fragment as its trigger', () => {
    expect(() =>
      render(
        <Popover label="Rename Acme" open={false} onOpenChange={() => undefined} trigger={<></>} />,
      ),
    ).toThrow(/Popover `trigger` takes a single element/);
  });
});
