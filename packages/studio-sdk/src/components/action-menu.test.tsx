import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ActionMenu, type ActionMenuItem } from './action-menu';

function setup() {
  const onRemove = vi.fn();
  const onEdit = vi.fn();
  render(
    <ActionMenu
      label="Actions for Acme"
      items={[
        { id: 'edit', label: 'Edit', onSelect: onEdit },
        { id: 'remove', label: 'Remove', onSelect: onRemove, danger: true },
      ]}
    />,
  );
  return { onRemove, onEdit };
}

describe('ActionMenu', () => {
  it('is a collapsed menu button named by its label', () => {
    setup();
    const trigger = screen.getByRole('button', { name: 'Actions for Acme' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('opens on click with focus on the first item, and runs an item', async () => {
    const user = userEvent.setup();
    const { onRemove } = setup();
    const trigger = screen.getByRole('button', { name: 'Actions for Acme' });
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
    await user.click(screen.getByRole('menuitem', { name: 'Remove' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('moves with the arrow keys, wraps, and closes on Escape back to the trigger', async () => {
    const user = userEvent.setup();
    setup();
    const trigger = screen.getByRole('button', { name: 'Actions for Acme' });
    trigger.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Remove' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('menuitem', { name: 'Remove' })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('reaches a refused item by the keys, says why, and takes no press on it', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <ActionMenu
        label="Actions for Acme"
        items={[
          { id: 'edit', label: 'Edit', onSelect: vi.fn() },
          { id: 'share', label: 'Share', onSelect, refusal: 'not with a key' },
        ]}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Actions for Acme' }));
    await user.keyboard('{ArrowDown}');
    const item = screen.getByRole('menuitem', { name: 'Share' });
    expect(item).toHaveFocus();
    expect(item).toHaveAttribute('aria-disabled', 'true');
    expect(item).toHaveAccessibleDescription(/^not with a key/);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('not with a key');
    await user.keyboard('{Enter}');
    await user.click(item);
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('closes on Tab back to the trigger', async () => {
    const user = userEvent.setup();
    render(<input aria-label="Name" />);
    setup();
    const trigger = screen.getByRole('button', { name: 'Actions for Acme' });
    await user.click(trigger);
    await user.tab();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("runs an item's action with focus already back on the trigger", async () => {
    const user = userEvent.setup();
    let focused: Element | null = null;
    const { onEdit } = setup();
    onEdit.mockImplementation(() => {
      focused = document.activeElement;
    });
    const trigger = screen.getByRole('button', { name: 'Actions for Acme' });
    await user.click(trigger);
    await user.keyboard('{Enter}');
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(focused).toBe(trigger);
  });

  it('leaves focus where the action it runs puts it', async () => {
    const user = userEvent.setup();
    render(<input aria-label="Name" />);
    const { onEdit } = setup();
    const field = screen.getByRole('textbox', { name: 'Name' });
    onEdit.mockImplementation(() => {
      field.focus();
    });
    await user.click(screen.getByRole('button', { name: 'Actions for Acme' }));
    await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull();
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(field).toHaveFocus();
  });

  it('closes on a press outside, leaving focus off the trigger', async () => {
    const user = userEvent.setup();
    setup();
    const trigger = screen.getByRole('button', { name: 'Actions for Acme' });
    await user.click(trigger);
    await user.click(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(trigger).not.toHaveFocus();
  });

  it("in flight, its trigger carries the Button's pending state and opens nothing", async () => {
    const user = userEvent.setup();
    const onShare = vi.fn();
    const items = [{ id: 'share', label: 'Share', onSelect: onShare }];
    const view = render(
      <ActionMenu label="Actions for Acme" items={items} pending={false} pendingLabel="Sharing" />,
    );
    const status = screen.getByRole('status');
    expect(status).toBeEmptyDOMElement();
    await user.click(screen.getByRole('button', { name: 'Actions for Acme' }));
    await user.click(screen.getByRole('menuitem', { name: 'Share' }));
    expect(onShare).toHaveBeenCalledTimes(1);

    view.rerender(
      <ActionMenu label="Actions for Acme" items={items} pending pendingLabel="Sharing" />,
    );
    const trigger = screen.getByRole('button', { name: 'Sharing…' });
    expect(trigger).toHaveFocus();
    expect(trigger).toBeEnabled();
    expect(trigger).toHaveAttribute('aria-disabled', 'true');
    expect(trigger).toHaveTextContent(/^Sharing…$/);
    expect(screen.getByRole('status')).toBe(status);
    expect(status).toHaveTextContent(/^Sharing…$/);
    expect(trigger.contains(status)).toBe(false);
    await user.click(trigger);
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    await user.keyboard('{ArrowDown}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    view.rerender(
      <ActionMenu label="Actions for Acme" items={items} pending={false} pendingLabel="Sharing" />,
    );
    expect(status).toBeEmptyDOMElement();
    await user.click(screen.getByRole('button', { name: 'Actions for Acme' }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('draws nothing with no items', () => {
    const { container } = render(<ActionMenu label="Actions for Acme" items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  describe('whose trigger leaves the page', () => {
    const edit = { id: 'edit', label: 'Edit', onSelect: vi.fn() };
    const menu = (items: readonly ActionMenuItem[]) => (
      <ActionMenu label="Actions for Acme" items={items} />
    );
    const list = (row: ReactNode) => <ul aria-label="Accounts">{row}</ul>;
    const openMenu = async () => {
      await userEvent.setup().click(screen.getByRole('button', { name: 'Actions for Acme' }));
      expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
    };

    it('puts the focus of its open list on the nearest block still there, once', async () => {
      const { rerender } = render(list(<li>{menu([edit])}</li>));
      await openMenu();
      const accounts = screen.getByRole('list', { name: 'Accounts' });
      const landed = vi.fn();
      accounts.addEventListener('focus', landed);
      rerender(list(null));
      await waitFor(() => {
        expect(accounts).toHaveFocus();
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(accounts).toHaveFocus();
      expect(landed).toHaveBeenCalledTimes(1);
    });

    it('puts it on the row when only the items are gone', async () => {
      const { rerender } = render(list(<li>{menu([edit])}</li>));
      await openMenu();
      rerender(list(<li>{menu([])}</li>));
      await waitFor(() => {
        expect(screen.getByRole('listitem')).toHaveFocus();
      });
    });

    it('leaves the focus where the page has put it', async () => {
      const page = (row: ReactNode) => (
        <>
          <input aria-label="Name" />
          {list(row)}
        </>
      );
      const { rerender } = render(page(<li>{menu([edit])}</li>));
      await openMenu();
      rerender(page(null));
      const field = screen.getByRole('textbox', { name: 'Name' });
      field.focus();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(field).toHaveFocus();
    });
  });
});
