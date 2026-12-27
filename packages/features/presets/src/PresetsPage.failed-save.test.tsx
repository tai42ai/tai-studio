import { ApiError } from '@tai42/api-client';
import { stateAttachmentsKey, stateDetailKey } from '@tai42/studio-sdk';
import { completionOwed } from '@tai42/test-support';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { presetVersionsKey } from './keys';
import { PresetsPage } from './PresetsPage';
import {
  baseClient,
  clickWhenInteractable,
  detail,
  fullProjection,
  renderWithProviders,
  versions,
} from './test-utils';

/** The text of a change to `version` that landed whose activation cascades did not all run. */
const owedAt = (version: number) =>
  `preset 'paris_weather' stands at version ${String(version)}; its activation cascades did not all run through`;
const OWED = owedAt(2);

/**
 * A server whose first `owingSaves` saves and every rollback land and answer their completion
 * owed, and whose later saves answer whole.
 */
function owingServer(owingSaves = 1) {
  const [first] = versions;
  const row = (version: number, current: boolean) => ({ ...first, version, is_current: current });
  const server = { preset: detail, rows: [row(1, true)], reads: Promise.resolve() };
  const savePresetVersion = vi
    .fn()
    .mockImplementation((_name: string, body: Partial<typeof detail>) => {
      const next = server.rows.length + 1;
      server.preset = { ...server.preset, ...body, active_version: next };
      server.rows = [
        ...server.rows.map((held) => ({ ...held, is_current: false })),
        row(next, true),
      ];
      return next <= owingSaves + 1
        ? Promise.reject(completionOwed(owedAt(next)))
        : Promise.resolve({ notes: [] });
    });
  const rollbackPreset = vi.fn().mockImplementation((_name: string, version: number) => {
    server.preset = { ...server.preset, active_version: version };
    server.rows = server.rows.map((held) => ({ ...held, is_current: held.version === version }));
    return Promise.reject(completionOwed(owedAt(version)));
  });
  const client = baseClient({
    listPresets: vi.fn().mockResolvedValue([detail]),
    getPreset: vi.fn().mockImplementation(() => server.reads.then(() => server.preset)),
    listPresetVersions: vi.fn().mockImplementation(() => server.reads.then(() => server.rows)),
    savePresetVersion,
    rollbackPreset,
  });
  return { server, savePresetVersion, client };
}

/** Hold the server's reads until the returned function is called. */
function holdReads(server: { reads: Promise<void> }): () => void {
  let release!: () => void;
  server.reads = new Promise((resolve) => {
    release = resolve;
  });
  return release;
}

/** Save a new version whose description differs, waiting until the server's answer closed the dialog. */
async function saveNewDescription(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(await screen.findByRole('button', { name: 'New version' }));
  await user.type(await screen.findByLabelText('Description'), ' again');
  await user.click(screen.getByRole('button', { name: 'Save as new version' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
}

describe('PresetsPage — a save the server answers with an error', () => {
  it("a save that landed with its cascades owed closes the dialog, shows the landed version as current and the server's text on the page", async () => {
    const { client } = owingServer();
    renderWithProviders(<PresetsPage search={{ preset: detail.name }} />, {
      client,
      projection: fullProjection(),
    });
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    await user.click(await screen.findByRole('button', { name: 'New version' }));
    await user.type(await screen.findByLabelText('Description'), ' again');
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    expect(await screen.findByText(OWED)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent(OWED);
    await waitFor(() => {
      expect(within(screen.getByTestId('version-row-2')).getByText('Current')).toBeInTheDocument();
    });
    expect(screen.queryByText(/Could not/)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(OWED)).toBeNull();
  });

  it('of two owed saves, the second sent during the reads of the first, the page says the second', async () => {
    const { server, client } = owingServer(2);
    renderWithProviders(<PresetsPage search={{ preset: detail.name }} />, {
      client,
      projection: fullProjection(),
    });
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    await screen.findByRole('button', { name: 'New version' });
    const release = holdReads(server);
    await saveNewDescription(user);
    await saveNewDescription(user);
    release();

    expect(await screen.findByText(owedAt(3))).toBeInTheDocument();
    expect(
      within(await screen.findByTestId('version-row-3')).getByText('Current'),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('of an owed save and an owed rollback sent during its reads, the page says the rollback', async () => {
    const { server, client } = owingServer(2);
    renderWithProviders(<PresetsPage search={{ preset: detail.name }} />, {
      client,
      projection: fullProjection(),
    });
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    await saveNewDescription(user);
    await screen.findByText(owedAt(2));
    const rollBack = await screen.findByRole('button', { name: 'Roll back to version 1' });
    const release = holdReads(server);
    await saveNewDescription(user);
    await user.click(rollBack);
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Roll back' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    release();

    expect(await screen.findByText(owedAt(1))).toBeInTheDocument();
    expect(within(screen.getByTestId('version-row-1')).getByText('Current')).toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('a field put back after a save that landed is sent by the next dialog', async () => {
    const { server, savePresetVersion, client } = owingServer();
    renderWithProviders(<PresetsPage search={{ preset: detail.name }} />, {
      client,
      projection: fullProjection(),
    });
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    await user.click(await screen.findByRole('button', { name: 'New version' }));
    await user.type(await screen.findByLabelText('Description'), ' again');
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));
    await screen.findByText(OWED);

    await user.click(screen.getByRole('button', { name: 'New version' }));
    const description = await screen.findByLabelText('Description');
    expect(description).toHaveValue('Paris weather again');
    await user.clear(description);
    await user.type(description, 'Paris weather');
    await user.click(screen.getByRole('button', { name: 'JSON' }));
    fireEvent.change(screen.getByLabelText('Fixed kwargs JSON'), {
      target: { value: JSON.stringify({ city: 'Rome' }) },
    });
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    await waitFor(() => {
      expect(savePresetVersion).toHaveBeenCalledTimes(2);
    });
    expect(savePresetVersion).toHaveBeenLastCalledWith(detail.name, {
      fixed_kwargs: { city: 'Rome' },
      description: 'Paris weather',
    });
    expect(server.preset).toMatchObject({
      fixed_kwargs: { city: 'Rome' },
      description: 'Paris weather',
    });
  });

  it('refreshes the reads of the state the saved version binds', async () => {
    const { queryClient } = renderWithProviders(<PresetsPage search={{ preset: detail.name }} />, {
      client: baseClient({
        listPresets: vi.fn().mockResolvedValue([detail]),
        getPreset: vi.fn().mockResolvedValue(detail),
        listPresetVersions: vi.fn().mockResolvedValue(versions),
        listStates: vi.fn().mockResolvedValue([{ name: 'counters' }]),
        listStateTemplates: vi.fn().mockResolvedValue([]),
        savePresetVersion: vi.fn().mockRejectedValue(completionOwed(OWED)),
      }),
      projection: fullProjection(),
    });
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    await user.click(await screen.findByRole('button', { name: 'New version' }));
    await user.click(await screen.findByRole('button', { name: 'Bind state (optional)' }));
    await user.click(await screen.findByRole('button', { name: 'Attach a state' }));
    await user.click(screen.getByRole('combobox', { name: 'State' }));
    await user.click(await screen.findByRole('option', { name: 'counters' }));
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    expect(await screen.findByText(OWED)).toBeInTheDocument();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: stateAttachmentsKey('counters') });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: stateDetailKey('counters') });
  });

  it.each([422, 500])(
    'a save refused with a %s reads the preset again and the next save still sends only the fields the person changed',
    async (status) => {
      let served: typeof detail = detail;
      const savePresetVersion = vi
        .fn()
        .mockImplementation((_name: string, body: Partial<typeof detail>) => {
          if (savePresetVersion.mock.calls.length > 1) {
            served = { ...served, ...body };
            return Promise.resolve({ notes: [] });
          }
          // Another writer's version stands; the refused save wrote nothing.
          served = { ...served, fixed_kwargs: { city: 'London' } };
          return Promise.reject(new ApiError('the save failed', status));
        });
      const getPreset = vi.fn().mockImplementation(() => Promise.resolve(served));
      renderWithProviders(<PresetsPage search={{ preset: detail.name }} />, {
        client: baseClient({
          listPresets: vi.fn().mockResolvedValue([detail]),
          getPreset,
          listPresetVersions: vi.fn().mockResolvedValue(versions),
          savePresetVersion,
        }),
        projection: fullProjection(),
      });
      const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
      await user.click(await screen.findByRole('button', { name: 'New version' }));
      await user.type(await screen.findByLabelText('Description'), ' again');
      await user.click(screen.getByRole('button', { name: 'Save as new version' }));
      await within(screen.getByRole('dialog')).findByText(/the save failed/);
      // The page behind the dialog shows the value read again.
      expect(await screen.findByText(/London/)).toBeInTheDocument();
      expect(getPreset).toHaveBeenCalledTimes(2);

      await user.type(screen.getByLabelText('Description'), '!');
      await user.click(screen.getByRole('button', { name: 'Save as new version' }));

      await waitFor(() => {
        expect(savePresetVersion).toHaveBeenCalledTimes(2);
      });
      expect(savePresetVersion).toHaveBeenLastCalledWith(detail.name, {
        description: 'Paris weather again!',
      });
      expect(served.fixed_kwargs).toEqual({ city: 'London' });
    },
  );

  it('the binding another writer changed meanwhile is not sent after a refused save', async () => {
    const [current] = versions;
    const bound = (state: string) => ({
      ...current,
      body: {
        ...current?.body,
        state_binding: {
          states: [
            {
              state,
              templates: [],
              subject_expr: { content: '.subject' },
              scope_expr: null,
              input_injections: [],
              updates: [],
            },
          ],
        },
      },
    });
    const savePresetVersion = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('the save failed', 422))
      .mockResolvedValue({ notes: [] });
    const { queryClient } = renderWithProviders(<PresetsPage search={{ preset: detail.name }} />, {
      client: baseClient({
        listPresets: vi.fn().mockResolvedValue([detail]),
        getPreset: vi.fn().mockResolvedValue(detail),
        listPresetVersions: vi
          .fn()
          .mockImplementation(() =>
            Promise.resolve([
              bound(savePresetVersion.mock.calls.length === 0 ? 'counters' : 'ledger'),
            ]),
          ),
        listStates: vi.fn().mockResolvedValue([{ name: 'counters' }, { name: 'ledger' }]),
        listStateTemplates: vi.fn().mockResolvedValue([]),
        savePresetVersion,
      }),
      projection: fullProjection(),
    });
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    await user.click(await screen.findByRole('button', { name: 'New version' }));
    await screen.findByRole('button', { name: 'Remove state counters' });
    await user.type(screen.getByLabelText('Description'), ' again');
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));
    await within(screen.getByRole('dialog')).findByText(/the save failed/);
    await waitFor(() => {
      expect(queryClient.getQueryData(presetVersionsKey(detail.name))).toEqual([bound('ledger')]);
    });

    await user.type(screen.getByLabelText('Description'), '!');
    expect(screen.getByRole('button', { name: 'Remove state counters' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    await waitFor(() => {
      expect(savePresetVersion).toHaveBeenCalledTimes(2);
    });
    expect(savePresetVersion).toHaveBeenLastCalledWith(detail.name, {
      description: 'Paris weather again!',
    });
  });
});
