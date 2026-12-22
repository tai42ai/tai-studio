import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  childFolders,
  type Folder,
  FolderBreadcrumb,
  folderPathTo,
  FolderPicker,
  FolderRow,
} from '../index';

const FOLDERS: Folder[] = [
  { id: 'w', name: 'Weather', parentId: null },
  { id: 'eu', name: 'Europe', parentId: 'w' },
  { id: 'us', name: 'Americas', parentId: 'w' },
  { id: 'misc', name: 'Misc', parentId: null },
];

describe('childFolders', () => {
  it('returns the direct children of a parent, name-sorted', () => {
    expect(childFolders(FOLDERS, 'w').map((f) => f.name)).toEqual(['Americas', 'Europe']);
  });

  it('returns the root folders for a null parent', () => {
    expect(childFolders(FOLDERS, null).map((f) => f.name)).toEqual(['Misc', 'Weather']);
  });
});

describe('folderPathTo', () => {
  it('is empty at the root', () => {
    expect(folderPathTo(FOLDERS, null)).toEqual([]);
  });

  it('walks root → … → current in order', () => {
    expect(folderPathTo(FOLDERS, 'eu').map((f) => f.name)).toEqual(['Weather', 'Europe']);
  });

  it('truncates a cyclic chain instead of looping forever', () => {
    const cyclic: Folder[] = [
      { id: 'a', name: 'A', parentId: 'b' },
      { id: 'b', name: 'B', parentId: 'a' },
    ];
    // Bounded by the seen-set: it stops rather than hanging, returning the reachable run.
    const path = folderPathTo(cyclic, 'a');
    expect(path.length).toBeLessThanOrEqual(2);
  });

  it('stops at a dangling parent reference', () => {
    const dangling: Folder[] = [{ id: 'x', name: 'X', parentId: 'ghost' }];
    expect(folderPathTo(dangling, 'x').map((f) => f.name)).toEqual(['X']);
  });
});

describe('FolderBreadcrumb', () => {
  it('renders the root crumb plus the path, marking the current level', () => {
    render(
      <FolderBreadcrumb
        folders={FOLDERS}
        currentFolderId="eu"
        onNavigate={() => undefined}
        rootLabel="All tools"
      />,
    );
    expect(screen.getByRole('button', { name: 'All tools' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Europe' })).toHaveAttribute('aria-current', 'page');
  });

  it('navigates to the root when the root crumb is clicked', async () => {
    const onNavigate = vi.fn();
    render(
      <FolderBreadcrumb
        folders={FOLDERS}
        currentFolderId="eu"
        onNavigate={onNavigate}
        rootLabel="All tools"
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'All tools' }));
    expect(onNavigate).toHaveBeenCalledWith(null);
  });

  it('navigates to an ancestor crumb', async () => {
    const onNavigate = vi.fn();
    render(
      <FolderBreadcrumb
        folders={FOLDERS}
        currentFolderId="eu"
        onNavigate={onNavigate}
        rootLabel="All tools"
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Weather' }));
    expect(onNavigate).toHaveBeenCalledWith('w');
  });
});

describe('FolderRow', () => {
  it('opens the folder it represents', async () => {
    const onOpen = vi.fn();
    const europe: Folder = { id: 'eu', name: 'Europe', parentId: 'w' };
    render(<FolderRow folder={europe} onOpen={onOpen} />);
    await userEvent.click(screen.getByRole('button', { name: 'Europe' }));
    expect(onOpen).toHaveBeenCalledWith('eu');
  });
});

describe('FolderPicker', () => {
  it('selects a folder through the listbox', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <FolderPicker
        value={null}
        onChange={onChange}
        folders={FOLDERS}
        onCreateFolder={() => Promise.resolve('new')}
        unfiledLabel="No folder"
      />,
    );
    await user.click(screen.getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: 'Europe' }));
    expect(onChange).toHaveBeenCalledWith('eu');
  });

  it('maps the unfiled option back to null', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <FolderPicker
        value="eu"
        onChange={onChange}
        folders={FOLDERS}
        onCreateFolder={() => Promise.resolve('new')}
        unfiledLabel="No folder"
      />,
    );
    await user.click(screen.getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: 'No folder' }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('creates a folder inline under the current selection and selects it', async () => {
    const onChange = vi.fn();
    const onCreateFolder = vi.fn(() => Promise.resolve('created-id'));
    render(
      <FolderPicker
        value="w"
        onChange={onChange}
        folders={FOLDERS}
        onCreateFolder={onCreateFolder}
        unfiledLabel="No folder"
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'New folder' }));
    await userEvent.type(screen.getByLabelText('New folder name'), 'Nordics');
    await userEvent.click(screen.getByRole('button', { name: 'Create' }));
    // The new folder's parent is the current selection.
    expect(onCreateFolder).toHaveBeenCalledWith('Nordics', 'w');
    expect(onChange).toHaveBeenCalledWith('created-id');
    // The draft input closes on success.
    expect(screen.queryByLabelText('New folder name')).not.toBeInTheDocument();
  });

  it('cancels inline creation without calling the creator', async () => {
    const onCreateFolder = vi.fn(() => Promise.resolve('x'));
    render(
      <FolderPicker
        value={null}
        onChange={() => undefined}
        folders={FOLDERS}
        onCreateFolder={onCreateFolder}
        unfiledLabel="No folder"
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'New folder' }));
    await userEvent.type(screen.getByLabelText('New folder name'), 'Scratch');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCreateFolder).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('New folder name')).not.toBeInTheDocument();
  });

  it('shows the error and keeps the draft in place when creation rejects, for a retry', async () => {
    const onCreateFolder = vi
      .fn<(name: string, parentId: string | null) => Promise<string>>()
      .mockRejectedValueOnce(new Error('conflict'))
      .mockResolvedValueOnce('ok-id');
    const onChange = vi.fn();
    render(
      <FolderPicker
        value={null}
        onChange={onChange}
        folders={FOLDERS}
        onCreateFolder={onCreateFolder}
        unfiledLabel="No folder"
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'New folder' }));
    const input = screen.getByLabelText('New folder name');
    await userEvent.type(input, 'Nordics');
    await userEvent.click(screen.getByRole('button', { name: 'Create' }));
    // Rejection leaves the draft open with its text so the operator can retry.
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText('New folder name')).toHaveValue('Nordics');
    // The failure is shown, never swallowed.
    expect(screen.getByRole('alert')).toHaveTextContent('conflict');
    // The retry succeeds via Enter and clears the error.
    await userEvent.type(input, '{Enter}');
    expect(onChange).toHaveBeenCalledWith('ok-id');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the focus on Create while the folder is created, and creates once', async () => {
    const user = userEvent.setup();
    let refuse: (error: Error) => void = () => undefined;
    const onCreateFolder = vi.fn(
      () =>
        new Promise<string>((_resolve, reject) => {
          refuse = reject;
        }),
    );
    render(
      <FolderPicker
        value={null}
        onChange={vi.fn()}
        folders={FOLDERS}
        onCreateFolder={onCreateFolder}
        unfiledLabel="No folder"
      />,
    );
    await user.click(screen.getByRole('button', { name: 'New folder' }));
    const create = screen.getByRole('button', { name: 'Create' });
    expect(create).toBeDisabled();
    await user.type(screen.getByLabelText('New folder name'), 'Nordics');
    create.focus();
    await user.keyboard('{Enter}');

    expect(create).not.toHaveAttribute('disabled');
    expect(create).toHaveAttribute('aria-disabled', 'true');
    expect(create).toHaveAccessibleName('Creating…');
    expect(create).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onCreateFolder).toHaveBeenCalledTimes(1);

    refuse(new Error('conflict'));
    expect(await screen.findByRole('alert')).toHaveTextContent('conflict');
    expect(create).toHaveAccessibleName('Create');
    expect(create).toHaveFocus();
  });

  it('keeps the focus in the name field when Enter creates, and creates once', async () => {
    const user = userEvent.setup();
    let refuse: (error: Error) => void = () => undefined;
    const onCreateFolder = vi.fn(
      () =>
        new Promise<string>((_resolve, reject) => {
          refuse = reject;
        }),
    );
    render(
      <FolderPicker
        value={null}
        onChange={vi.fn()}
        folders={FOLDERS}
        onCreateFolder={onCreateFolder}
        unfiledLabel="No folder"
      />,
    );
    await user.click(screen.getByRole('button', { name: 'New folder' }));
    const name = screen.getByLabelText('New folder name');
    await user.type(name, 'Nordics{Enter}');
    expect(name).not.toHaveAttribute('disabled');
    expect(name).toHaveAttribute('readonly');
    expect(name).toHaveFocus();
    await user.keyboard('x{Enter}');
    expect(name).toHaveValue('Nordics');
    expect(onCreateFolder).toHaveBeenCalledTimes(1);

    refuse(new Error('conflict'));
    expect(await screen.findByRole('alert')).toHaveTextContent('conflict');
    expect(name).not.toHaveAttribute('readonly');
    expect(name).toHaveFocus();
  });

  it('offers no create without a creator', () => {
    render(
      <FolderPicker value={null} onChange={vi.fn()} folders={FOLDERS} unfiledLabel="No folder" />,
    );
    expect(screen.queryByRole('button', { name: 'New folder' })).not.toBeInTheDocument();
  });

  it('shows a not-configured create refusal as the off note, not an error', async () => {
    const onCreateFolder = vi.fn(() =>
      Promise.reject(
        Object.assign(new Error('Tool metadata needs a tool_meta store.'), {
          status: 501,
          code: 'tool-meta-not-configured',
        }),
      ),
    );
    render(
      <FolderPicker
        value={null}
        onChange={vi.fn()}
        folders={FOLDERS}
        onCreateFolder={onCreateFolder}
        unfiledLabel="No folder"
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'New folder' }));
    await userEvent.type(screen.getByLabelText('New folder name'), 'Nordics');
    await userEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(await screen.findByTestId('feature-disabled')).toHaveTextContent(
      'Tool metadata needs a tool_meta store.',
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
