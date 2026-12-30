/** Every field that acts on Enter leaves the Enter that accepts a composed word to the input method. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { type ReactNode, useCallback, useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { writeSession } from '../hooks/test-write-session';
import { NavigationProvider } from '../navigation/context';
import { useSearchCommit } from '../navigation/use-search-commit';
import { AttachmentEntry } from '../schema-form/attachment-entry';
import { FormReadyHost } from '../testing';
import { FolderActionsMenu } from './folder-actions';
import { FolderPicker } from './folder-nav';
import { SearchableSelect } from './searchable-select';
import { TagsInput } from './tags';
import { TypedNameEntry } from './typed-name-entry';

const WORD = 'にほん';

/** A field holding the composed word, and what its Enter calls. */
interface Held {
  readonly field: HTMLElement;
  readonly acted: ReturnType<typeof vi.fn>;
}

function typed(field: HTMLElement, acted: Held['acted'], word = WORD): Held {
  fireEvent.change(field, { target: { value: word } });
  return { field, acted };
}

function tagBox(): Held {
  const acted = vi.fn();
  render(<TagsInput value={[]} onChange={acted} aria-label="Tags" />);
  return typed(screen.getByLabelText('Tags'), acted);
}

function searchableList(): Held {
  const acted = vi.fn();
  render(
    <SearchableSelect
      aria-label="Language"
      searchLabel="Search languages"
      options={[
        { value: 'ja', label: WORD },
        { value: 'ja-2', label: `${WORD} 2` },
      ]}
      value=""
      onValueChange={acted}
    />,
  );
  fireEvent.keyDown(screen.getByRole('combobox', { name: 'Language' }), { key: 'ArrowDown' });
  return typed(screen.getByRole('combobox', { name: 'Search languages' }), acted);
}

function typedName(): Held {
  const acted = vi.fn();
  render(
    <TypedNameEntry
      value={null}
      onChange={acted}
      disabled={false}
      ariaLabel="Name"
      note="A note."
    />,
  );
  return typed(screen.getByLabelText('Name'), acted);
}

function attachment(): Held {
  const acted = vi.fn();
  render(<AttachmentEntry onAdd={acted} />, { wrapper: FormReadyHost });
  return typed(screen.getByRole('textbox'), acted, 'res-1');
}

function newFolder(): Held {
  const acted = vi.fn(() => Promise.resolve('new'));
  render(
    <FolderPicker
      value={null}
      onChange={vi.fn()}
      folders={[]}
      onCreateFolder={acted}
      unfiledLabel="No folder"
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'New folder' }));
  return typed(screen.getByLabelText('New folder name'), acted);
}

async function renamedFolder(): Promise<Held> {
  const acted = vi.fn().mockResolvedValue({ id: 'f1', name: WORD, parent_id: null });
  const folder = { id: 'f1', name: 'Alpha', parentId: null };
  render(
    <FolderActionsMenu
      folder={folder}
      folders={[folder]}
      onFoldersChanged={() => Promise.resolve()}
      lineEnds={{ opened: vi.fn(), failed: vi.fn(), noted: vi.fn() }}
    />,
    { wrapper: writeSession({ renameFolder: acted }) },
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Rename folder Alpha' }));
  const dialog = await screen.findByRole('dialog');
  return typed(within(dialog).getByLabelText('Folder name'), acted);
}

function SearchBox(): ReactNode {
  const containerRef = useRef<HTMLDivElement>(null);
  const buildSearch = useCallback((q: string | undefined) => ({ q }), []);
  useSearchCommit({
    token: 'tools',
    containerRef,
    searchLabel: 'Filter tools',
    committedValue: '',
    draft: WORD,
    buildSearch,
    containerMissingError: 'container ref did not attach',
  });
  return (
    <div ref={containerRef}>
      <input aria-label="Filter tools" />
    </div>
  );
}

function filterBox(): Held {
  const acted = vi.fn();
  render(
    <NavigationProvider
      value={{
        navigate: acted,
        resolvePath: () => '/x',
        navigatePlugin: vi.fn(),
        resolvePluginPath: () => '/x',
      }}
    >
      <SearchBox />
    </NavigationProvider>,
  );
  return typed(screen.getByLabelText('Filter tools'), acted);
}

afterEach(() => {
  globalThis.sessionStorage.clear();
});

describe.each([
  ['a tag box', tagBox],
  ['a searchable list', searchableList],
  ['a typed name', typedName],
  ['a typed attachment', attachment],
  ["a new folder's name", newFolder],
  ["a renamed folder's name", renamedFolder],
  ["a page's filter box", filterBox],
])('%s', (_, renderField) => {
  it.each([
    ['within the composition', { isComposing: true }],
    // Safari's order: the key comes after `compositionend`.
    ['after it', { isComposing: false, keyCode: 229 }],
  ])('leaves the Enter that accepts a composed word, sent %s', async (_order, sent) => {
    const { field, acted } = await renderField();
    expect(fireEvent.keyDown(field, { key: 'Enter', ...sent })).toBe(true);
    expect(acted).not.toHaveBeenCalled();

    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => {
      expect(acted).toHaveBeenCalledTimes(1);
    });
  });
});

it('leaves the keys that move through composed words where a searchable list would take them', () => {
  const { field } = searchableList();
  const highlighted = field.getAttribute('aria-activedescendant');
  for (const key of ['ArrowDown', 'End', 'Tab']) {
    fireEvent.keyDown(field, { key, isComposing: true });
  }
  expect(field).toBeInTheDocument();
  expect(field).toHaveAttribute('aria-activedescendant', highlighted);
  expect(field).toHaveFocus();
});
