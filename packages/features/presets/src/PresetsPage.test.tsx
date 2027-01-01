/**
 * Responsive master/detail focus tests for the presets page. Below 1024
 * (`useBreakpoint().isSinglePane`) selecting a row hides the list pane that held
 * the just-activated link, so focus must be MOVED deliberately: onto the detail
 * heading when a preset is selected, and back onto the originating row on Back —
 * otherwise focus drops to <body> (WCAG 2.4.3). A deep-link that arrives already
 * selected must NOT steal focus on load. The detail record loads async, so the
 * heading takes focus as soon as it mounts, not only on the selection tick.
 */
import { ApiError, type MeProjection, type PresetRecord } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { cancelDialog, heldWrite } from '@tai42/test-support';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PresetsPage } from './PresetsPage';
import {
  baseClient,
  fillCreatable,
  fullProjection,
  renderWithProviders,
  type StubApiClient,
} from './test-utils';

afterEach(() => {
  vi.unstubAllGlobals();
});

function record(name: string): PresetRecord {
  return {
    name,
    owner: 'u-test',
    enabled: true,
    visibility: 'private',
    shared_with: null,
    runs_as: null,
    runs_as_fingerprint: null,
    transferred_at: null,
    transferred_by: null,
    seeded_as: null,
    base_tool: 'weather',
    description: 'A preset',
    active_version: 1,
    extensions: [],
    output_schema: null,
    input_schema: null,
    input_map: null,
    output_map: null,
    state_binding: null,
    conversions: [],
    conflicted: false,
    conflicted_reason: null,
    displaced_from: null,
    uses: [],
    used_by: [],
  };
}

/** A client that can drive the master list and a full detail pane. */
function detailClient(names: readonly string[] = ['paris']): StubApiClient {
  return {
    listPresets: vi.fn().mockResolvedValue(names.map(record)),
    getPreset: vi.fn().mockImplementation((name: string) => Promise.resolve(record(name))),
    listPresetVersions: vi.fn().mockResolvedValue([]),
    listToolMeta: vi.fn().mockResolvedValue({ folders: [], meta: [] }),
  };
}

interface PresetsSearch {
  readonly preset?: string;
}

/**
 * Render `PresetsPage` inside a stateful harness whose navigate spy updates the
 * search param it receives — exactly how the shell router drives it — so a click
 * (or Back) actually changes the selection and fires the focus effect.
 */
function renderPresetsHarness(
  client: StubApiClient,
  initial: PresetsSearch = {},
  projection?: MeProjection,
) {
  let setSearch: ((next: PresetsSearch) => void) | undefined;
  function Harness(): ReactNode {
    const [search, setSearchState] = useState<PresetsSearch>(initial);
    setSearch = setSearchState;
    return <PresetsPage search={search} />;
  }
  const navigate = vi.fn((_token: string, next?: PresetsSearch) => {
    setSearch?.({ preset: next?.preset });
  });
  return renderWithProviders(<Harness />, {
    client,
    navigate,
    ...(projection === undefined ? {} : { projection }),
  });
}

/** Force `useBreakpoint` into the single-pane band (below 1024, not phone). */
function stubSinglePane(): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query !== '(max-width: 639px)',
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

describe('PresetsPage — responsive master/detail focus', () => {
  it('moves focus to the detail heading when a preset is selected (client-side change)', async () => {
    const user = userEvent.setup({ delay: null });
    renderPresetsHarness(detailClient(['paris']));

    await user.click(await screen.findByRole('link', { name: 'Open preset paris' }));

    const heading = await screen.findByRole('heading', { level: 2, name: /paris/ });
    await waitFor(() => {
      expect(heading).toHaveFocus();
    });
  });

  it('does NOT steal focus on an initial deep-link mount (focus follows changes only)', async () => {
    renderPresetsHarness(detailClient(['paris']), { preset: 'paris' });

    const heading = await screen.findByRole('heading', { level: 2, name: /paris/ });
    // The heading exists and is focusable, but a page opened straight at
    // `?preset=paris` must not yank focus onto it on load.
    expect(heading).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  it('returns focus to the originating row on Back (single-pane)', async () => {
    const user = userEvent.setup({ delay: null });
    stubSinglePane();
    renderPresetsHarness(detailClient(['paris']), { preset: 'paris' });

    // Single-pane with a selection → the detail pane shows a Back control.
    const back = await screen.findByRole('link', { name: 'Back' });
    await user.click(back);

    // The selection clears (the no-selection state returns).
    expect(await screen.findByText('No preset selected')).toBeInTheDocument();
    // Focus returns to the originating list row.
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Open preset paris' })).toHaveFocus();
    });
  });
});

describe('PresetsPage — a share refused after its dialog is gone', () => {
  it("shows the refusal under the page's header", async () => {
    const refused = deferred<never>();
    renderPresetsHarness(
      {
        ...detailClient(['paris']),
        listPrincipals: vi.fn().mockResolvedValue([]),
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
        sharePreset: vi.fn(() => refused.promise),
      },
      { preset: 'paris' },
      fullProjection(),
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Share preset paris' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share paris' });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Share paris' })).toBeNull();

    refused.reject(new ApiError('sharing is off', 403));
    expect(
      await screen.findByText('Could not share preset paris: sharing is off'),
    ).toBeInTheDocument();
  });
});

describe('PresetsPage — a write that ends after its dialog was cancelled', () => {
  function openPage(overrides: StubApiClient, preset: string | null = 'paris') {
    const { navigate } = renderPresetsHarness(
      {
        ...detailClient(['paris', 'rome']),
        getPreset: vi.fn((name: string) => Promise.resolve({ ...record(name), fixed_kwargs: {} })),
        getPresetReferees: vi.fn().mockResolvedValue({ action: 'delete', holders: [] }),
        ...overrides,
      },
      preset === null ? {} : { preset },
      fullProjection(),
    );
    return { navigate, user: userEvent.setup({ delay: null, pointerEventsCheck: 0 }) };
  }
  type User = ReturnType<typeof openPage>['user'];

  async function confirmDelete(user: User): Promise<void> {
    await user.click(await screen.findByRole('button', { name: 'Delete preset paris' }));
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await cancelDialog(screen.getByRole('dialog'));
  }

  async function saveDetails(user: User): Promise<void> {
    const edit = await screen.findByRole('button', { name: 'Edit details for paris' });
    await waitFor(() => {
      expect(edit).toBeEnabled();
    });
    await user.click(edit);
    await user.type(screen.getByLabelText('Display name'), 'Sent');
    await user.click(screen.getByRole('button', { name: 'Save details' }));
    await cancelDialog(screen.getByRole('dialog'));
  }

  async function saveVersion(user: User): Promise<void> {
    await user.click(await screen.findByRole('button', { name: 'New version' }));
    await user.type(await screen.findByLabelText('Description'), ' sent');
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));
    await cancelDialog(screen.getByRole('dialog'));
  }

  async function rename(user: User): Promise<void> {
    await user.click(await screen.findByRole('button', { name: 'Rename preset paris' }));
    await user.type(screen.getByLabelText('New name'), 'lyon');
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    await cancelDialog(screen.getByRole('dialog'));
  }

  it('leaves the dialog opened since, and what is typed there, where a save lands', async () => {
    const save = heldWrite();
    const { user } = openPage({ savePresetVersion: save.write });
    await saveVersion(user);
    await user.click(screen.getByRole('button', { name: 'New version' }));
    await user.type(await screen.findByLabelText('Description'), ' typed');

    await save.land({ notes: [] });
    expect(screen.getByLabelText('Description')).toHaveValue('A preset typed');
  });

  it('leaves the details dialog opened since, and what is typed there, where a details save lands', async () => {
    const save = heldWrite();
    const { user } = openPage({ upsertToolMeta: save.write });
    await saveDetails(user);
    await user.click(screen.getByRole('button', { name: 'Edit details for paris' }));
    await user.type(screen.getByLabelText('Display name'), 'Typed');

    await save.land({});
    expect(screen.getByLabelText('Display name')).toHaveValue('Typed');
  });

  it.each([
    ['deletePreset', confirmDelete, { name: 'paris', deleted: true }],
    ['renamePreset', rename, { name: 'lyon' }],
  ])(
    'leaves the person on the preset they opened since where a %s lands',
    async (route, act, answer) => {
      const write = heldWrite();
      const { user, navigate } = openPage({ [route]: write.write });
      await act(user);
      await user.click(screen.getByRole('link', { name: 'Open preset rome' }));
      await screen.findByRole('heading', { level: 2, name: /rome/ });
      navigate.mockClear();

      await write.land(answer);
      expect(navigate).not.toHaveBeenCalled();
    },
  );

  it('leaves the create opened since, and what is typed there, where a create lands', async () => {
    const create = heldWrite();
    const { user, navigate } = openPage({ ...baseClient(), createPreset: create.write }, null);
    await user.click(await screen.findByRole('button', { name: 'Create preset' }));
    const form = within(screen.getByRole('dialog'));
    await fillCreatable(user);
    await user.click(form.getByRole('button', { name: 'Create preset' }));
    await waitFor(() => {
      expect(create.write).toHaveBeenCalledTimes(1);
    });
    await cancelDialog(screen.getByRole('dialog'));
    await user.click(screen.getByRole('button', { name: 'Create preset' }));
    await user.type(screen.getByLabelText('Name'), 'typed');

    await create.land(record('paris_weather'));
    expect(screen.getByLabelText('Name')).toHaveValue('typed');
    expect(navigate).not.toHaveBeenCalled();
  });

  /** A page whose preset has two versions and whose overlay holds one folder. */
  const HISTORY_AND_FOLDER: StubApiClient = {
    listPresetVersions: vi.fn().mockResolvedValue(
      [1, 2].map((version) => ({
        version,
        body: {},
        tags: [],
        is_current: version === 2,
        created_at: '2026-01-02T00:00:00Z',
      })),
    ),
    listToolMeta: vi.fn().mockResolvedValue({
      folders: [{ id: 'f1', name: 'Weather', parent_id: null }],
      meta: [],
    }),
  };

  async function rollBack(user: User): Promise<void> {
    await user.click(await screen.findByRole('button', { name: 'Roll back to version 1' }));
    await user.click(screen.getByRole('button', { name: 'Roll back' }));
    await cancelDialog(screen.getByRole('dialog'));
  }

  async function deleteFolder(user: User): Promise<void> {
    await user.click(await screen.findByRole('button', { name: 'Delete folder Weather' }));
    await user.click(screen.getByRole('button', { name: 'Delete folder' }));
    await cancelDialog(screen.getByRole('dialog'));
  }

  it.each([
    ['rollbackPreset', rollBack, 'roll back preset paris to version 1'],
    ['deleteFolder', deleteFolder, 'delete folder Weather'],
    ['deletePreset', confirmDelete, 'delete preset paris'],
    ['renamePreset', rename, 'rename preset paris'],
    ['upsertToolMeta', saveDetails, 'edit the details of preset paris'],
    ['savePresetVersion', saveVersion, 'save a new version of preset paris'],
  ])(
    'says a refused %s under the header until the next dialog opens',
    async (route, act, about) => {
      const write = heldWrite();
      const { user } = openPage({ ...HISTORY_AND_FOLDER, [route]: write.write });
      await act(user);

      await write.refuse(new ApiError('the store is read-only', 409));
      const line = `Could not ${about}: the store is read-only`;
      expect(screen.getByText(line)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Rename preset paris' }));
      expect(screen.queryByText(line)).not.toBeInTheDocument();
    },
  );

  it('says a refused create under the header', async () => {
    const create = heldWrite();
    const { user } = openPage({ ...baseClient(), createPreset: create.write }, null);
    await user.click(await screen.findByRole('button', { name: 'Create preset' }));
    const form = within(screen.getByRole('dialog'));
    await fillCreatable(user);
    await user.click(form.getByRole('button', { name: 'Create preset' }));
    await waitFor(() => {
      expect(create.write).toHaveBeenCalledTimes(1);
    });
    await cancelDialog(screen.getByRole('dialog'));

    await create.refuse(new ApiError('the store is read-only', 409));
    expect(
      screen.getByText('Could not create preset paris_weather: the store is read-only'),
    ).toBeInTheDocument();
  });

  it('lists a created preset whose tags were not saved, and says so under the header', async () => {
    const created = record('paris_weather');
    const tags = heldWrite();
    const { user } = openPage(
      {
        ...baseClient(),
        listPresets: vi.fn().mockResolvedValueOnce([]).mockResolvedValue([created]),
        createPreset: vi.fn().mockResolvedValue(created),
        upsertToolMeta: tags.write,
      },
      null,
    );
    await user.click(await screen.findByRole('button', { name: 'Create preset' }));
    const form = within(screen.getByRole('dialog'));
    await fillCreatable(user);
    await user.type(form.getByLabelText('Tags'), 'geo');
    await user.click(form.getByRole('button', { name: 'Add tag' }));
    await user.click(form.getByRole('button', { name: 'Create preset' }));
    await waitFor(() => {
      expect(tags.write).toHaveBeenCalledTimes(1);
    });

    await tags.refuse(new ApiError('the overlay store is down', 500));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.getByText(
        'Could not save the tags of preset paris_weather, which was created: the overlay store is down',
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('link', { name: 'Open preset paris_weather' }),
    ).toBeInTheDocument();
  });

  it('says a refused delete of an unreadable stored preset under the header', async () => {
    const remove = heldWrite();
    const fault = new ApiError('cannot be read', 500, 'stored-preset-unreadable', undefined, {
      preset: 'broken',
    });
    const { user } = openPage(
      { listPresets: vi.fn().mockRejectedValue(fault), deletePreset: remove.write },
      null,
    );
    const opener = await screen.findByRole('button', { name: "Delete preset 'broken'" });
    await user.click(opener);
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await cancelDialog(screen.getByRole('dialog'));

    await remove.refuse(new ApiError('the store is read-only', 409));
    expect(
      screen.getByText('Could not delete preset broken: the store is read-only'),
    ).toBeInTheDocument();
  });

  it('leaves the confirm opened since where a delete of an unreadable stored preset lands', async () => {
    const remove = heldWrite();
    const fault = new ApiError('cannot be read', 500, 'stored-preset-unreadable', undefined, {
      preset: 'broken',
    });
    const { user } = openPage(
      { listPresets: vi.fn().mockRejectedValue(fault), deletePreset: remove.write },
      null,
    );
    const opener = await screen.findByRole('button', { name: "Delete preset 'broken'" });
    await user.click(opener);
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await cancelDialog(screen.getByRole('dialog'));
    await user.click(opener);

    await remove.land({ name: 'broken', deleted: true });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('PresetsPage — a tags edit refused after its preset was left', () => {
  it("shows the refusal under the page's header", async () => {
    const edit = heldWrite();
    const { navigate } = renderPresetsHarness(
      {
        ...detailClient(['paris', 'rome']),
        listPresetVersions: vi
          .fn()
          .mockResolvedValue([
            { version: 1, body: record('paris'), tags: [], created_at: 't1', is_current: true },
          ]),
        setPresetVersionTags: edit.write,
      },
      { preset: 'paris' },
      fullProjection(),
    );
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    await user.click(await screen.findByRole('button', { name: 'Edit tags for version 1' }));
    await user.click(screen.getByRole('button', { name: 'Save tags' }));
    expect(edit.write).toHaveBeenCalledTimes(1);
    act(() => {
      navigate('presets', { preset: 'rome' });
    });
    await edit.refuse(new ApiError('the store is away', 503));
    expect(
      await screen.findByText(
        'Could not edit the tags of preset paris version 1: the store is away',
      ),
    ).toBeInTheDocument();
  });
});
