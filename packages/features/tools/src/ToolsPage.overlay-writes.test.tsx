/**
 * The tools page's overlay writes against the overlay read they build on: the per-tool
 * Edit and the folder actions are offered only once the tool_meta read has loaded — a
 * merge-patch seeded from an unread overlay would overwrite the stored display name,
 * tags, badges, folder and visibility with blanks — and stay over a failed re-read of a
 * loaded overlay, whose values are still held; a failed save shows the
 * server's error in the open dialog, cleared when the dialog closes, and one refused after
 * that is said under the page's header.
 */
import { ApiError, type ToolMetaOverlay } from '@tai42/api-client';
import { toolMetaKey } from '@tai42/studio-sdk';
import { __resetContributions } from '@tai42/studio-sdk/testing';
import { heldWrite, settleReads } from '@tai42/test-support';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fullProjection, renderWithProviders, type StubApiClient, tagRow } from './test-utils';
import { ToolsPage } from './ToolsPage';

afterEach(() => {
  __resetContributions();
  globalThis.localStorage.clear();
});

const FILED_OVERLAY: ToolMetaOverlay = {
  folders: [{ id: 'f1', name: 'Weather', parent_id: null }],
  meta: [
    {
      tool_name: 'echo',
      display_name: 'Echo',
      tags: ['alpha'],
      badges: [],
      folder_id: null,
      hidden: null,
    },
  ],
};

function client(over: StubApiClient = {}): StubApiClient {
  return {
    listTools: vi.fn().mockResolvedValue(['echo']),
    listToolTags: vi.fn().mockResolvedValue([tagRow('echo')]),
    listToolMeta: vi.fn().mockResolvedValue(FILED_OVERLAY),
    upsertToolMeta: vi.fn().mockResolvedValue({}),
    ...over,
  };
}

describe('ToolsPage — overlay writes wait for the overlay read', () => {
  it('offers no Edit while the overlay read is loading, then offers it once it lands', async () => {
    let resolveMeta: (value: ToolMetaOverlay) => void = () => undefined;
    const pending = new Promise<ToolMetaOverlay>((resolve) => {
      resolveMeta = resolve;
    });
    renderWithProviders(<ToolsPage search={{}} />, {
      client: client({ listToolMeta: vi.fn().mockReturnValue(pending) }),
      projection: fullProjection(),
    });

    expect(await screen.findByText('echo')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit tool echo' })).toBeNull();

    resolveMeta(FILED_OVERLAY);
    expect(await screen.findByRole('button', { name: 'Edit tool echo' })).toBeInTheDocument();
  });

  it('offers no Edit when the overlay read failed, so no blank save can overwrite it', async () => {
    renderWithProviders(<ToolsPage search={{}} />, {
      client: client({
        listToolMeta: vi.fn().mockRejectedValue(new ApiError('overlay down', 500, 'internal')),
      }),
      projection: fullProjection(),
    });

    expect(await screen.findByText(/overlay down/)).toBeInTheDocument();
    expect(screen.getByText('echo')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit tool echo' })).toBeNull();
  });

  it("keeps the Edit and the folder actions over a failed overlay re-read, said on the page's line", async () => {
    const listToolMeta = vi.fn().mockResolvedValue(FILED_OVERLAY);
    const { queryClient } = renderWithProviders(<ToolsPage search={{}} />, {
      client: client({ listToolMeta }),
      projection: fullProjection(),
    });

    expect(
      await screen.findByRole('button', { name: 'Rename folder Weather' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit tool echo' })).toBeInTheDocument();

    listToolMeta.mockRejectedValue(new ApiError('overlay down', 500, 'internal'));
    await queryClient.invalidateQueries({ queryKey: toolMetaKey });

    expect(await screen.findByText('Could not refresh tools: overlay down')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rename folder Weather' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit tool echo' })).toBeInTheDocument();
  });
});

describe('ToolsPage — a failed overlay save shows its error', () => {
  it('shows the server error in the dialog and clears it when the dialog closes', async () => {
    const user = userEvent.setup();
    const upsertToolMeta = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('database exploded', 500, 'internal'))
      .mockResolvedValue({});
    renderWithProviders(<ToolsPage search={{}} />, {
      client: client({ upsertToolMeta }),
      projection: fullProjection(),
    });

    await user.click(await screen.findByRole('button', { name: 'Edit tool echo' }));
    await screen.findByText('Edit echo');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(/database exploded/)).toBeInTheDocument();
    // The form stays so the user can retry.
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByText('Edit echo')).toBeNull();
    });
    await user.click(screen.getByRole('button', { name: 'Edit tool echo' }));
    await screen.findByText('Edit echo');
    expect(screen.queryByText(/database exploded/)).toBeNull();
  });
});

describe('ToolsPage — the edit dialog after a save', () => {
  it('closes once the saved values are read again, and opens next on them', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    const reread = heldWrite();
    const listToolMeta = vi
      .fn()
      .mockResolvedValueOnce(FILED_OVERLAY)
      .mockImplementation(reread.write);
    renderWithProviders(<ToolsPage search={{}} />, {
      client: client({ listToolMeta }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Edit tool echo' }));
    await user.clear(screen.getByLabelText('Display name'));
    await user.type(screen.getByLabelText('Display name'), 'Say it back');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await settleReads();
    expect(screen.getByText('Edit echo')).toBeInTheDocument();

    await reread.land({
      ...FILED_OVERLAY,
      meta: FILED_OVERLAY.meta.map((row) => ({ ...row, display_name: 'Say it back' })),
    });
    expect(screen.queryByText('Edit echo')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Edit tool echo' }));
    expect(screen.getByLabelText('Display name')).toHaveValue('Say it back');
    expect(listToolMeta).toHaveBeenCalledTimes(2);
  });
});

describe('ToolsPage — an overlay save that lands after its dialog was closed', () => {
  it('leaves the dialog opened since, and what is typed there', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    const save = heldWrite();
    renderWithProviders(<ToolsPage search={{}} />, {
      client: client({ upsertToolMeta: save.write }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Edit tool echo' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByText('Edit echo')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Edit tool echo' }));
    await user.type(screen.getByLabelText('Display name'), ' typed');

    await save.land({});
    expect(screen.getByLabelText('Display name')).toHaveValue('Echo typed');
  });
});

describe('ToolsPage — an overlay write refused after its dialog was closed', () => {
  const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });

  it.each([
    ['upsertToolMeta', 'Edit tool echo', 'Save', 'edit the details of tool echo'],
    ['deleteFolder', 'Delete folder Weather', 'Delete folder', 'delete folder Weather'],
  ])(
    '%s is said under the header, until the next dialog opens',
    async (route, opener, confirm, about) => {
      const write = heldWrite();
      renderWithProviders(<ToolsPage search={{}} />, {
        client: client({ [route]: write.write }),
        projection: fullProjection(),
      });
      const line = `Could not ${about}: the store is read-only`;
      const refused = new ApiError('the store is read-only', 409);
      await user.click(await screen.findByRole('button', { name: opener }));
      await user.click(screen.getByRole('button', { name: confirm }));
      await write.refuse(refused);
      expect(screen.getByText('the store is read-only')).toBeInTheDocument();
      expect(screen.queryByText(line)).toBeNull();

      await user.click(screen.getByRole('button', { name: confirm }));
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).toBeNull();
      await write.refuse(refused);
      expect(screen.getByText(line)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Rename folder Weather' }));
      expect(screen.queryByText(line)).toBeNull();
    },
  );
});

describe('ToolsPage — an extension save refused', () => {
  const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
  const line = 'Could not save the extension sets of tool echo: the store is read-only';

  async function saveExtensions() {
    const save = heldWrite();
    let leave!: () => void;
    function Held(): ReactNode {
      const [tool, setTool] = useState<string | undefined>('echo');
      leave = () => {
        setTool(undefined);
      };
      return <ToolsPage search={tool === undefined ? {} : { tool }} />;
    }
    renderWithProviders(<Held />, {
      client: client({
        getToolSchema: vi.fn().mockResolvedValue({
          input: { type: 'object', properties: {} },
          output: null,
          description: null,
        }),
        getToolExtensions: vi.fn().mockResolvedValue({ combos: [['marka']], available: [] }),
        listPresets: vi.fn().mockResolvedValue([]),
        setToolExtensions: save.write,
      }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Edit extension sets' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }));
    expect(save.write).toHaveBeenCalledTimes(1);
    return {
      refuse: () => save.refuse(new ApiError('the store is read-only', 409)),
      leave: () => {
        act(leave);
      },
    };
  }

  it('is said in its dialog alone while that stands', async () => {
    const { refuse } = await saveExtensions();
    await refuse();
    expect(
      within(screen.getByRole('dialog')).getByText('the store is read-only'),
    ).toBeInTheDocument();
    expect(screen.queryByText(line)).toBeNull();
  });

  it('is said under the header once the person left the tool', async () => {
    const { refuse, leave } = await saveExtensions();
    leave();
    await refuse();
    expect(await screen.findByText(line)).toBeInTheDocument();
  });
});
