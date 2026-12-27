/**
 * The notes a version change answers with stand under the page's header, one per line, until
 * the next dialog opens.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PresetsPage } from './PresetsPage';
import {
  baseClient,
  clickWhenInteractable,
  detail,
  fullProjection,
  renderWithProviders,
  type StubApiClient,
  versions,
} from './test-utils';

const NAME = detail.name;

function openPage(overrides: StubApiClient) {
  const [current] = versions;
  renderWithProviders(<PresetsPage search={{ preset: NAME }} />, {
    client: baseClient({
      listPresets: vi.fn().mockResolvedValue([detail]),
      getPreset: vi.fn().mockResolvedValue(detail),
      listPresetVersions: vi
        .fn()
        .mockResolvedValue([current, { ...current, version: 1, is_current: false }]),
      ...overrides,
    }),
    projection: fullProjection(),
  });
  return userEvent.setup({ delay: null, pointerEventsCheck: 0 });
}
type User = ReturnType<typeof openPage>;

async function saveVersion(user: User): Promise<void> {
  await user.click(await screen.findByRole('button', { name: 'New version' }));
  await user.type(await screen.findByLabelText('Description'), ' again');
  await user.click(screen.getByRole('button', { name: 'Save as new version' }));
}

async function rollBack(user: User): Promise<void> {
  await user.click(await screen.findByRole('button', { name: 'Roll back to version 1' }));
  await clickWhenInteractable(user, screen.getByRole('button', { name: 'Roll back' }));
}

describe('PresetsPage — the notes of a version change', () => {
  it.each([
    ['savePresetVersion', saveVersion, 'save version notes'],
    ['rollbackPreset', rollBack, 'rollback notes'],
  ])('shows the notes a %s answers with until the next dialog opens', async (route, act, name) => {
    const user = openPage({
      [route]: vi.fn().mockResolvedValue({ notes: ['first line', 'second line'] }),
    });
    await act(user);

    const status = await screen.findByRole('status', { name });
    expect(
      within(status)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['first line', 'second line']);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await user.click(screen.getByRole('button', { name: `Rename preset ${NAME}` }));
    expect(screen.queryByRole('status', { name })).toBeNull();
  });

  it.each([
    ['savePresetVersion', saveVersion],
    ['rollbackPreset', rollBack],
  ])('shows nothing where a %s answers no note', async (route, act) => {
    const write = vi.fn().mockResolvedValue({ notes: [] });
    const user = openPage({ [route]: write });
    await act(user);

    await waitFor(() => {
      expect(write).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.queryByRole('status', { name: /notes$/ })).toBeNull();
  });
});
