/**
 * The delete-preset confirm on its own: the consequence copy for a live preset, a
 * quarantined record and a stored row no read could classify, a refused delete
 * whose body names holders — its first line above the list, Delete held —
 * and the shared tool overlay and display names refreshed after a delete.
 */
import { ApiError } from '@tai42/api-client';
import { toolMetaKey } from '@tai42/studio-sdk';
import { StaticToolDisplayNamesProvider } from '@tai42/studio-sdk/testing';
import { pressHeld } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DeletePresetDialog } from './DeletePresetDialog';
import { clickWhenInteractable, fullProjection, renderWithProviders } from './test-utils';

const noHolders = (): Promise<{ action: 'delete'; holders: [] }> =>
  Promise.resolve({ action: 'delete', holders: [] });

describe('DeletePresetDialog', () => {
  it.each([
    [false, 'Soft-deletes the preset and tears down its tool (and its branch tools).'],
    [true, 'Removes the quarantined record. No live tool is touched.'],
    [
      null,
      "Deletes the stored preset; a registered preset's tool (and its branch tools) is torn down with it, a quarantined record is removed alone.",
    ],
  ])('names the consequence when conflicted is %s', async (conflicted, consequence) => {
    renderWithProviders(
      <DeletePresetDialog
        onFailed={vi.fn()}
        name="paris_weather"
        conflicted={conflicted}
        onClose={vi.fn()}
        onDeleted={vi.fn()}
      />,
      { client: { getPresetReferees: vi.fn(noHolders) }, projection: fullProjection() },
    );
    const dialog = await screen.findByRole('dialog', { name: 'Delete preset — paris_weather' });
    expect(within(dialog).getByText(consequence)).toBeInTheDocument();
  });

  it('a refusal naming holders shows its first line and lists them, Delete held', async () => {
    const user = userEvent.setup({ delay: null });
    const message = "preset 'paris_weather' cannot be deleted — held by:\n  hook 'h1'";
    const deletePreset = vi.fn().mockRejectedValue(
      new ApiError(message, 409, undefined, undefined, {
        error: message,
        holders: [{ kind: 'hook', tag: 'hooks', name: 'h1', locator: {}, summary: "hook 'h1'" }],
      }),
    );
    const onDeleted = vi.fn();
    renderWithProviders(
      <DeletePresetDialog
        onFailed={vi.fn()}
        name="paris_weather"
        conflicted={false}
        onClose={vi.fn()}
        onDeleted={onDeleted}
      />,
      {
        client: { getPresetReferees: vi.fn(noHolders), deletePreset },
        projection: fullProjection(),
      },
    );

    const confirm = await screen.findByRole('button', { name: 'Delete' });
    await clickWhenInteractable(user, confirm);

    expect(
      await screen.findByText("preset 'paris_weather' cannot be deleted — held by:"),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: "hook 'h1'" })).toBeInTheDocument();
    await pressHeld(confirm);
    expect(deletePreset).toHaveBeenCalledTimes(1);
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('refreshes the shared tool overlay and every picker’s display names after a delete', async () => {
    const user = userEvent.setup({ delay: null });
    const deletePreset = vi.fn().mockResolvedValue({ name: 'paris_weather', deleted: true });
    const onDeleted = vi.fn();
    const reload = vi.fn();
    const { queryClient } = renderWithProviders(
      <StaticToolDisplayNamesProvider names={{ paris_weather: 'Paris' }} reload={reload}>
        <DeletePresetDialog
          onFailed={vi.fn()}
          name="paris_weather"
          conflicted={false}
          onClose={vi.fn()}
          onDeleted={onDeleted}
        />
      </StaticToolDisplayNamesProvider>,
      {
        client: { getPresetReferees: vi.fn(noHolders), deletePreset },
        projection: fullProjection(),
      },
    );
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await clickWhenInteractable(user, await screen.findByRole('button', { name: 'Delete' }));

    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalled();
    });
    expect(deletePreset).toHaveBeenCalledWith('paris_weather');
    // A delete clears the removed tools' overlay rows (folder, tags, display name).
    expect(invalidate).toHaveBeenCalledWith({ queryKey: toolMetaKey });
    expect(reload).toHaveBeenCalledOnce();
  });
});
