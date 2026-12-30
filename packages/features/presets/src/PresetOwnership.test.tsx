/**
 * A preset's ownership: the visibility and Disabled badges on its list row and its
 * detail, the owner's New version, Edit details, Rename, Share… and Delete (another
 * person's preset offers none of them), and the share it sends.
 */
import { ApiError, type PresetDetail as PresetDetailView } from '@tai42/api-client';
import { unheldLineEnds } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PresetDetail } from './PresetDetail';
import { PresetsList } from './PresetsList';
import {
  detail,
  emptyMeta,
  fullProjection,
  record,
  renderWithProviders,
  type StubApiClient,
  versions,
} from './test-utils';

function renderDetail(over: Partial<PresetDetailView>, client: StubApiClient = {}) {
  return renderWithProviders(
    <PresetDetail lineEnds={unheldLineEnds} onOwed={vi.fn()} name={detail.name} />,
    {
      client: {
        getPreset: vi.fn().mockResolvedValue({ ...detail, ...over }),
        listPresetVersions: vi.fn().mockResolvedValue(versions),
        listToolMeta: vi.fn().mockResolvedValue(emptyMeta),
        ...client,
      },
      projection: fullProjection(),
    },
  );
}

describe('Presets — ownership', () => {
  it("badges a row's visibility and a disabled preset", async () => {
    renderWithProviders(<PresetsList lineEnds={unheldLineEnds} search={{}} />, {
      client: {
        listPresets: vi.fn().mockResolvedValue([{ ...record, shared_with: '*', enabled: false }]),
        listToolMeta: vi.fn().mockResolvedValue(emptyMeta),
      },
      projection: fullProjection(),
    });

    const link = await screen.findByRole('link', { name: `Open preset ${record.name}` });
    const row = link.closest('tr') as HTMLElement;
    expect(within(row).getByText('Shared')).toBeInTheDocument();
    expect(within(row).getByText('Disabled')).toBeInTheDocument();
  });

  it("offers the owner's acts on the caller's preset", async () => {
    renderDetail({});

    for (const name of [
      'New version',
      `Edit details for ${detail.name}`,
      `Rename preset ${detail.name}`,
      `Share preset ${detail.name}`,
      `Delete preset ${detail.name}`,
    ]) {
      expect(await screen.findByRole('button', { name })).toBeInTheDocument();
    }
    expect(screen.getByRole('heading', { name: new RegExp(detail.name) })).toHaveTextContent(
      'Private',
    );
  });

  it("offers none of them on another person's shared preset, which reads read-only", async () => {
    renderDetail({ owner: 'u-other', shared_with: ['u-test'] });

    expect(
      await screen.findByText(
        'Saving a new version is outside your access — this preset is shown read-only.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Shared with 1')).toBeInTheDocument();
    for (const name of [/^Edit details/, /^Rename preset/, /^Share preset/, /^Delete preset/]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it('shares a preset with everyone, then reloads it', async () => {
    const user = userEvent.setup();
    const sharePreset = vi.fn().mockResolvedValue({});
    const getPreset = vi.fn().mockResolvedValue(detail);
    renderDetail(
      {},
      {
        getPreset,
        sharePreset,
        listPrincipals: vi.fn().mockResolvedValue([]),
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
      },
    );

    await user.click(await screen.findByRole('button', { name: `Share preset ${detail.name}` }));
    const dialog = await screen.findByRole('dialog', { name: `Share ${detail.name}` });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));

    await waitFor(() => {
      expect(sharePreset).toHaveBeenCalledWith(detail.name, { with: '*' });
    });
    await waitFor(() => {
      expect(getPreset).toHaveBeenCalledTimes(2);
    });
  });

  it('offers Unshare beside the error of a share that landed and answered an error', async () => {
    const user = userEvent.setup();
    let landed = false;
    renderDetail(
      {},
      {
        getPreset: vi
          .fn()
          .mockImplementation(() =>
            Promise.resolve({ ...detail, shared_with: landed ? '*' : null }),
          ),
        sharePreset: vi.fn(() => {
          landed = true;
          return Promise.reject(new ApiError('the gateway timed out', 504));
        }),
        listPrincipals: vi.fn().mockResolvedValue([]),
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
      },
    );

    await user.click(await screen.findByRole('button', { name: `Share preset ${detail.name}` }));
    const dialog = await screen.findByRole('dialog', { name: `Share ${detail.name}` });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));

    expect(await within(dialog).findByText(/the gateway timed out/)).toBeInTheDocument();
    expect(await within(dialog).findByRole('button', { name: 'Unshare' })).toBeInTheDocument();
  });

  it('unshares a shared preset through its unshare act', async () => {
    const user = userEvent.setup();
    const unsharePreset = vi.fn().mockResolvedValue({});
    renderDetail(
      {},
      {
        getPreset: vi.fn().mockResolvedValue({ ...detail, shared_with: '*' }),
        unsharePreset,
        listPrincipals: vi.fn().mockResolvedValue([]),
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
      },
    );

    await user.click(await screen.findByRole('button', { name: `Share preset ${detail.name}` }));
    const dialog = await screen.findByRole('dialog', { name: `Share ${detail.name}` });
    await user.click(within(dialog).getByRole('button', { name: 'Unshare' }));

    await waitFor(() => {
      expect(unsharePreset).toHaveBeenCalledExactlyOnceWith(detail.name);
    });
  });
});
