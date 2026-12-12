import type { MemberDirectory } from '@tai42/api-client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { personOptions, PersonPicker } from './person-picker';
import { directoryRead, memberRow, renderAsAdmin } from './test-principal-harness';

describe('personOptions', () => {
  it("lists every person of the directory, a several-principal person per principal, a person the platform holds by its display name, the caller's first and named as its own", () => {
    const directory: MemberDirectory = {
      members: [
        memberRow('m-1', 'alice@example.com', ['p-a']),
        memberRow('m-2', 'bob@example.com', ['p-b1', 'p-b2']),
        memberRow('p-hand', null, ['p-hand']),
      ],
      invites: [],
    };
    expect(personOptions(directory, (id) => id === 'p-b2')).toEqual({
      options: [
        { value: 'p-b2', label: 'bob@example.com · Name p-b2 (you)' },
        { value: 'p-a', label: 'alice@example.com' },
        { value: 'p-b1', label: 'bob@example.com · Name p-b1' },
        { value: 'p-hand', label: 'Name p-hand' },
      ],
      own: 'p-b2',
    });
  });
});

describe('PersonPicker', () => {
  it("preselects the caller's own option", async () => {
    const onChange = vi.fn();
    renderAsAdmin(
      <PersonPicker
        directory={directoryRead([
          memberRow('m-1', 'alice@example.com', ['p-a']),
          memberRow('m-0', 'admin@example.com', ['p-admin']),
        ])}
        value=""
        onChange={onChange}
      />,
    );
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith('p-admin');
    });
  });

  it("preselects no one when the caller's principal is not offered", async () => {
    const onChange = vi.fn();
    renderAsAdmin(
      <PersonPicker
        directory={directoryRead([memberRow('m-1', 'alice@example.com', ['p-a'])])}
        value=""
        onChange={onChange}
      />,
    );
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'New owner' })).toHaveTextContent(
        'Select a person',
      );
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows the loading placeholder while the directory is first read', () => {
    renderAsAdmin(
      <PersonPicker
        directory={directoryRead([], { data: undefined })}
        value=""
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'New owner' })).toHaveTextContent(
      'Loading people…',
    );
  });

  it("shows the opening read's failure with Retry, which reads the directory again", async () => {
    const refetch = vi.fn(() => Promise.resolve());
    renderAsAdmin(
      <PersonPicker
        directory={directoryRead([], {
          data: undefined,
          isError: true,
          error: new Error('directory down'),
          refetch,
        })}
        value=""
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText('directory down')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
