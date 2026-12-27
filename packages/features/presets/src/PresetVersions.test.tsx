/**
 * Version-history tests: rows render newest-first with the current badge, and a
 * rollback confirm calls `rollbackPreset` and invalidates the list + detail keys.
 */
import { ApiError } from '@tai42/api-client';
import { type OwedEnd, toolsListKey } from '@tai42/studio-sdk';
import { completionOwed, unheldLineEnds } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { presetDetailKey, presetsListKey, presetVersionsKey } from './keys';
import { PresetVersions } from './PresetVersions';
import {
  clickWhenInteractable,
  fullProjection,
  renderWithProviders,
  type StubApiClient,
} from './test-utils';

function version(v: number, isCurrent: boolean) {
  return {
    version: v,
    body: {
      base_tool: 'weather',
      description: '',
      fixed_kwargs: {},
      extensions: [],
      tags: [],
      output_schema: null,
    },
    tags: [],
    created_at: `t${String(v)}`,
    is_current: isCurrent,
  };
}

describe('PresetVersions', () => {
  it('renders versions newest-first with a current badge', async () => {
    // Server order is historical-first; the panel must present newest-first.
    const client: StubApiClient = {
      listPresetVersions: vi.fn().mockResolvedValue([version(1, false), version(2, true)]),
    };
    const { container } = renderWithProviders(
      <PresetVersions
        lineEnds={unheldLineEnds}
        onOwed={vi.fn()}
        name="paris_weather"
        owner="u-test"
      />,
      {
        projection: fullProjection(),
        client,
      },
    );

    await screen.findByTestId('version-row-2');
    const rows = [...container.querySelectorAll('[data-testid^="version-row-"]')];
    expect(rows[0]?.getAttribute('data-testid')).toBe('version-row-2');
    expect(rows[1]?.getAttribute('data-testid')).toBe('version-row-1');
    expect(screen.getByText('Current')).toBeInTheDocument();
  });

  it('threads per-version tags into a Tags column', async () => {
    const tagged = { ...version(2, true), tags: ['stable'] };
    const client: StubApiClient = {
      listPresetVersions: vi.fn().mockResolvedValue([version(1, false), tagged]),
    };
    renderWithProviders(
      <PresetVersions
        lineEnds={unheldLineEnds}
        onOwed={vi.fn()}
        name="paris_weather"
        owner="u-test"
      />,
      {
        projection: fullProjection(),
        client,
      },
    );

    await screen.findByTestId('version-row-2');
    expect(screen.getByRole('columnheader', { name: 'Tags' })).toBeInTheDocument();
    expect(screen.getByText('stable')).toBeInTheDocument();
  });

  it('edits a version tag through the dialog and invalidates the versions key', async () => {
    const user = userEvent.setup({ delay: null });
    const setPresetVersionTags = vi
      .fn()
      .mockResolvedValue({ name: 'paris_weather', version: 2, tags: ['stable', 'reviewed'] });
    const tagged = { ...version(2, true), tags: ['stable'] };
    const client: StubApiClient = {
      listPresetVersions: vi.fn().mockResolvedValue([version(1, false), tagged]),
      setPresetVersionTags,
    };
    const { queryClient } = renderWithProviders(
      <PresetVersions
        lineEnds={unheldLineEnds}
        onOwed={vi.fn()}
        name="paris_weather"
        owner="u-test"
      />,
      {
        projection: fullProjection(),
        client,
      },
    );
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await user.click(await screen.findByRole('button', { name: 'Edit tags for version 2' }));
    await user.type(screen.getByLabelText('Tags'), 'reviewed');
    await user.click(screen.getByRole('button', { name: 'Add tag' }));
    await user.click(screen.getByRole('button', { name: 'Save tags' }));

    expect(setPresetVersionTags).toHaveBeenCalledWith('paris_weather', 2, ['stable', 'reviewed']);
    // Tags are an annotation on an immutable body — only the versions key is invalidated.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: presetVersionsKey('paris_weather') });
  });

  it('rolls back through the confirm and invalidates the list + detail keys', async () => {
    const user = userEvent.setup({ delay: null });
    const rollbackPreset = vi
      .fn()
      .mockResolvedValue({ name: 'paris_weather', active_version: 1, notes: [] });
    const client: StubApiClient = {
      listPresetVersions: vi.fn().mockResolvedValue([version(1, false), version(2, true)]),
      rollbackPreset,
    };
    const { queryClient } = renderWithProviders(
      <PresetVersions
        lineEnds={unheldLineEnds}
        onOwed={vi.fn()}
        name="paris_weather"
        owner="u-test"
      />,
      {
        projection: fullProjection(),
        client,
      },
    );
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await user.click(await screen.findByRole('button', { name: 'Roll back to version 1' }));
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Roll back' }));

    expect(rollbackPreset).toHaveBeenCalledWith('paris_weather', 1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: presetsListKey });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: presetDetailKey('paris_weather') });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: presetVersionsKey('paris_weather') });
    // Rollback rebinds the live tool, so the tools master list must refetch too.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: toolsListKey });
  });

  it('marks the version now active where a rollback lands with its cascades owed', async () => {
    const user = userEvent.setup({ delay: null });
    const text = "preset 'paris_weather' stands at version 1; its activation cascades did not run";
    const onOwed = vi.fn<OwedEnd>();
    const failed = vi.fn();
    const { queryClient } = renderWithProviders(
      <PresetVersions
        lineEnds={{ ...unheldLineEnds, failed }}
        onOwed={onOwed}
        name="paris_weather"
        owner="u-test"
      />,
      {
        projection: fullProjection(),
        client: {
          listPresetVersions: vi
            .fn()
            .mockResolvedValueOnce([version(1, false), version(2, true)])
            .mockResolvedValue([version(1, true), version(2, false)]),
          rollbackPreset: vi.fn().mockRejectedValue(completionOwed(text)),
        },
      },
    );

    await user.click(await screen.findByRole('button', { name: 'Roll back to version 1' }));
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Roll back' }));

    await waitFor(() => {
      expect(onOwed).toHaveBeenCalledWith(text, expect.any(Promise));
    });
    await onOwed.mock.calls[0]?.[1];
    expect(queryClient.getQueryData(presetVersionsKey('paris_weather'))).toEqual([
      version(1, true),
      version(2, false),
    ]);
    await waitFor(() => {
      expect(within(screen.getByTestId('version-row-1')).getByText('Current')).toBeInTheDocument();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(failed).not.toHaveBeenCalled();
    expect(within(screen.getByTestId('version-row-2')).queryByText('Current')).toBeNull();
  });

  it('keeps the confirm open over a refused rollback', async () => {
    const user = userEvent.setup({ delay: null });
    const onOwed = vi.fn();
    renderWithProviders(
      <PresetVersions
        lineEnds={unheldLineEnds}
        onOwed={onOwed}
        name="paris_weather"
        owner="u-test"
      />,
      {
        projection: fullProjection(),
        client: {
          listPresetVersions: vi.fn().mockResolvedValue([version(1, false), version(2, true)]),
          rollbackPreset: vi.fn().mockRejectedValue(new ApiError('version 1 cannot bind', 400)),
        },
      },
    );

    await user.click(await screen.findByRole('button', { name: 'Roll back to version 1' }));
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Roll back' }));

    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByText(/version 1 cannot bind/)).toBeInTheDocument();
    expect(onOwed).not.toHaveBeenCalled();
  });
});
