import { ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { heldWrite } from '@tai42/test-support';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ServedEndpointsPage } from './ServedEndpointsPage';
import { fullProjection, renderWithProviders } from './test-utils';

const TOOLS = ['echo', 'sum'];

/** The `alpha` mount as `listSubMcp` serves it: the row shows the served URL verbatim. */
function served(transport: string) {
  return {
    tools: ['echo'],
    transport,
    mount_url: '/mounted/alpha',
    endpoint_url: '/mounted/alpha/connect',
    access_pattern: '^/mounted/alpha/.*$',
  };
}

const UNREAD = 'The existing sub-MCPs are not read yet, so nothing was created. Create again.';

describe('ServedEndpointsPage', () => {
  it('renders the page header', async () => {
    const client = {
      listSubMcp: vi.fn().mockResolvedValue({}),
      listTools: vi.fn().mockResolvedValue(TOOLS),
    };
    renderWithProviders(<ServedEndpointsPage search={{}} />, {
      client,
      projection: fullProjection(),
    });

    expect(screen.getByRole('heading', { name: 'Served endpoints' })).toBeInTheDocument();
    // The page still owns the sub-MCP listing + create surfaces.
    expect(await screen.findByText('Sub-MCP servers')).toBeInTheDocument();
  });

  it('lists sub-MCP servers with their transport, endpoint, and tools', async () => {
    const client = {
      listSubMcp: vi.fn().mockResolvedValue({ alpha: served('sse') }),
      listTools: vi.fn().mockResolvedValue(TOOLS),
    };
    renderWithProviders(<ServedEndpointsPage search={{}} />, {
      client,
      projection: fullProjection(),
    });

    expect(await screen.findByText('alpha')).toBeInTheDocument();
    // Every table is inside a `ScrollRegion`: a bare table on a 320 px page
    // widens the document instead of scrolling inside its own box.
    for (const table of document.querySelectorAll('table')) {
      expect(table.closest('.tai-scroll-region')).not.toBeNull();
    }
    // The hidden Actions header wears the published clip class, not a partial
    // hand-rolled copy of it that stays selectable and readable to a magnifier.
    expect(screen.getByText('Actions')).toHaveClass('tai-visually-hidden');
    // The transport and the URL a client connects to are surfaced per row.
    expect(screen.getByText('sse')).toBeInTheDocument();
    expect(screen.getByText('/mounted/alpha/connect')).toBeInTheDocument();
    // The tool badge in the list row.
    expect(screen.getAllByText('echo').length).toBeGreaterThan(0);
  });

  it('shows an empty state when there are no sub-MCP servers', async () => {
    const client = {
      listSubMcp: vi.fn().mockResolvedValue({}),
      listTools: vi.fn().mockResolvedValue(TOOLS),
    };
    renderWithProviders(<ServedEndpointsPage search={{}} />, {
      client,
      projection: fullProjection(),
    });

    expect(await screen.findByText('No sub-MCP servers')).toBeInTheDocument();
  });

  it('surfaces a list fetch failure as a loud error', async () => {
    const client = {
      listSubMcp: vi.fn().mockRejectedValue(new Error('list boom')),
      listTools: vi.fn().mockResolvedValue(TOOLS),
    };
    renderWithProviders(<ServedEndpointsPage search={{}} />, {
      client,
      projection: fullProjection(),
    });

    expect(await screen.findByText('list boom')).toBeInTheDocument();
  });

  it('says under the slug that the replace check is off while the list cannot be read', async () => {
    const client = {
      listSubMcp: vi.fn().mockRejectedValue(new Error('list boom')),
      listTools: vi.fn().mockResolvedValue(TOOLS),
    };
    renderWithProviders(<ServedEndpointsPage search={{}} />, {
      client,
      projection: fullProjection(),
    });

    expect(
      await screen.findByText(
        'Could not read the existing sub-MCPs: list boom. Whether this slug replaces one is unknown.',
      ),
    ).toBeInTheDocument();
  });

  it('creates a sub-MCP from a slug and selected tools on the default transport', async () => {
    const user = userEvent.setup();
    const createSubMcp = vi
      .fn()
      .mockResolvedValue({ slug: 'beta', tools: ['sum'], transport: 'http' });
    const client = {
      listSubMcp: vi.fn().mockResolvedValue({}),
      listTools: vi.fn().mockResolvedValue(TOOLS),
      createSubMcp,
    };
    renderWithProviders(<ServedEndpointsPage search={{}} />, {
      client,
      projection: fullProjection(),
    });

    await screen.findByRole('checkbox', { name: 'sum' });
    await user.type(screen.getByRole('textbox', { name: 'Slug' }), 'beta');
    await user.click(screen.getByRole('checkbox', { name: 'sum' }));
    await user.click(screen.getByRole('button', { name: /Create sub-MCP/ }));

    await waitFor(() => {
      expect(createSubMcp).toHaveBeenCalledWith('beta', ['sum'], 'http');
    });
  });

  it('creates a sub-MCP on a chosen transport', async () => {
    const user = userEvent.setup();
    const createSubMcp = vi
      .fn()
      .mockResolvedValue({ slug: 'beta', tools: ['sum'], transport: 'sse' });
    const client = {
      listSubMcp: vi.fn().mockResolvedValue({}),
      listTools: vi.fn().mockResolvedValue(TOOLS),
      createSubMcp,
    };
    renderWithProviders(<ServedEndpointsPage search={{}} />, {
      client,
      projection: fullProjection(),
    });

    await screen.findByRole('checkbox', { name: 'sum' });
    await user.type(screen.getByRole('textbox', { name: 'Slug' }), 'beta');
    await user.click(screen.getByRole('checkbox', { name: 'sum' }));
    await user.click(screen.getByRole('radio', { name: 'SSE' }));
    await user.click(screen.getByRole('button', { name: /Create sub-MCP/ }));

    await waitFor(() => {
      expect(createSubMcp).toHaveBeenCalledWith('beta', ['sum'], 'sse');
    });
  });

  it('offers only the transports a served endpoint is reached over', async () => {
    renderWithProviders(<ServedEndpointsPage search={{}} />, {
      client: {
        listSubMcp: vi.fn().mockResolvedValue({}),
        listTools: vi.fn().mockResolvedValue(TOOLS),
      },
      projection: fullProjection(),
    });

    await screen.findByRole('checkbox', { name: 'sum' });
    const transports = screen.getByRole('radiogroup', { name: 'Transport' });
    expect(
      within(transports)
        .getAllByRole('radio')
        .map((radio) => radio.getAttribute('value')),
    ).toEqual(['http', 'sse']);
  });

  it('warns and confirms before replacing an existing slug', async () => {
    const user = userEvent.setup();
    const createSubMcp = vi
      .fn()
      .mockResolvedValue({ slug: 'alpha', tools: ['sum'], transport: 'http' });
    const client = {
      listSubMcp: vi.fn().mockResolvedValue({ alpha: served('http') }),
      listTools: vi.fn().mockResolvedValue(TOOLS),
      createSubMcp,
    };
    renderWithProviders(<ServedEndpointsPage search={{}} />, {
      client,
      projection: fullProjection(),
    });

    await screen.findByRole('checkbox', { name: 'sum' });
    await user.type(screen.getByRole('textbox', { name: 'Slug' }), 'alpha');
    await user.click(screen.getByRole('checkbox', { name: 'sum' }));

    // The slug already exists — a loud inline warning precedes any write.
    expect(screen.getByText(/already exists\. Registering will replace it/)).toBeInTheDocument();

    // Submitting a swap does NOT write until confirmed.
    await user.click(screen.getByRole('button', { name: /Create sub-MCP/ }));
    const dialog = await screen.findByRole('dialog');
    expect(createSubMcp).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Replace sub-MCP' }));
    await waitFor(() => {
      expect(createSubMcp).toHaveBeenCalledWith('alpha', ['sum'], 'http');
    });
  });

  it('creates nothing while the list is being read, then confirms the replacement it shows', async () => {
    const user = userEvent.setup();
    const list = deferred<Record<string, ReturnType<typeof served>>>();
    const createSubMcp = vi
      .fn()
      .mockResolvedValue({ slug: 'alpha', tools: ['sum'], transport: 'http' });
    const client = {
      listSubMcp: vi.fn(() => list.promise),
      listTools: vi.fn().mockResolvedValue(TOOLS),
      createSubMcp,
    };
    renderWithProviders(<ServedEndpointsPage search={{}} />, {
      client,
      projection: fullProjection(),
    });

    await user.click(await screen.findByRole('checkbox', { name: 'sum' }));
    const slug = screen.getByRole('textbox', { name: 'Slug' });
    await user.type(slug, 'alpha{Enter}');
    expect(createSubMcp).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /Create sub-MCP/ }));
    expect(createSubMcp).not.toHaveBeenCalled();
    expect(screen.getByText(UNREAD)).toBeInTheDocument();

    await act(async () => {
      list.resolve({ alpha: served('http') });
      await list.promise;
    });
    await waitFor(() => {
      expect(screen.queryByText(UNREAD)).not.toBeInTheDocument();
    });
    await user.click(await screen.findByRole('button', { name: /Create sub-MCP/ }));
    const dialog = await screen.findByRole('dialog');
    expect(createSubMcp).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Replace sub-MCP' }));
    await waitFor(() => {
      expect(createSubMcp).toHaveBeenCalledExactlyOnceWith('alpha', ['sum'], 'http');
    });
  });

  it('reads the list again on a create after its read failed, and creates nothing', async () => {
    const user = userEvent.setup();
    const createSubMcp = vi.fn();
    const listSubMcp = vi.fn().mockRejectedValue(new Error('list boom'));
    renderWithProviders(<ServedEndpointsPage search={{}} />, {
      client: { listSubMcp, listTools: vi.fn().mockResolvedValue(TOOLS), createSubMcp },
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('checkbox', { name: 'sum' }));
    await user.type(screen.getByRole('textbox', { name: 'Slug' }), 'alpha');
    await screen.findByText(/Could not read the existing sub-MCPs/);
    listSubMcp.mockResolvedValue({ alpha: served('http') });

    await user.click(screen.getByRole('button', { name: /Create sub-MCP/ }));

    expect(
      await screen.findByText(/already exists\. Registering will replace it/),
    ).toBeInTheDocument();
    expect(createSubMcp).not.toHaveBeenCalled();
  });

  it('blocks creation with loud field errors and sends no request', async () => {
    const user = userEvent.setup();
    const createSubMcp = vi.fn();
    const client = {
      listSubMcp: vi.fn().mockResolvedValue({}),
      listTools: vi.fn().mockResolvedValue(TOOLS),
      createSubMcp,
    };
    renderWithProviders(<ServedEndpointsPage search={{}} />, {
      client,
      projection: fullProjection(),
    });

    await screen.findByRole('checkbox', { name: 'sum' });
    await user.click(screen.getByRole('button', { name: /Create sub-MCP/ }));

    expect(await screen.findByText('A slug is required.')).toBeInTheDocument();
    expect(screen.getByText('Select at least one tool for the sub-MCP.')).toBeInTheDocument();
    expect(createSubMcp).not.toHaveBeenCalled();
  });

  it('after a refused create, a create blocked by a blank slug shows the slug error and no refusal', async () => {
    const user = userEvent.setup();
    const refusal = 'unknown tool: sum';
    const createSubMcp = vi.fn().mockRejectedValue(new ApiError(refusal, 400));
    const client = {
      listSubMcp: vi.fn().mockResolvedValue({}),
      listTools: vi.fn().mockResolvedValue(TOOLS),
      createSubMcp,
    };
    renderWithProviders(<ServedEndpointsPage search={{}} />, {
      client,
      projection: fullProjection(),
    });

    await screen.findByRole('checkbox', { name: 'sum' });
    const slug = screen.getByRole('textbox', { name: 'Slug' });
    await user.type(slug, 'beta');
    await user.click(screen.getByRole('checkbox', { name: 'sum' }));
    await user.click(screen.getByRole('button', { name: /Create sub-MCP/ }));
    expect(await screen.findByText(refusal)).toBeInTheDocument();

    await user.clear(slug);
    await user.click(screen.getByRole('button', { name: /Create sub-MCP/ }));

    expect(await screen.findByText('A slug is required.')).toBeInTheDocument();
    expect(screen.queryByText(refusal)).not.toBeInTheDocument();
    expect(createSubMcp).toHaveBeenCalledOnce();
  });

  it('deletes a sub-MCP only after the confirm dialog', async () => {
    const user = userEvent.setup();
    const deleteSubMcp = vi.fn().mockResolvedValue({ slug: 'alpha', removed: true });
    const client = {
      listSubMcp: vi.fn().mockResolvedValue({ alpha: served('http') }),
      listTools: vi.fn().mockResolvedValue(TOOLS),
      deleteSubMcp,
    };
    renderWithProviders(<ServedEndpointsPage search={{}} />, {
      client,
      projection: fullProjection(),
    });

    await screen.findByText('alpha');
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    const dialog = await screen.findByRole('dialog');
    expect(deleteSubMcp).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(deleteSubMcp).toHaveBeenCalledWith('alpha');
  });

  it('surfaces a tool-list failure inside the create form', async () => {
    const client = {
      listSubMcp: vi.fn().mockResolvedValue({}),
      listTools: vi.fn().mockRejectedValue(new Error('tools boom')),
    };
    renderWithProviders(<ServedEndpointsPage search={{}} />, {
      client,
      projection: fullProjection(),
    });

    expect(await screen.findByText('tools boom')).toBeInTheDocument();
  });

  it('wears the ghost style on the per-row sub-MCP Delete, not filled danger', async () => {
    const client = {
      listSubMcp: vi.fn().mockResolvedValue({ alpha: served('sse') }),
      listTools: vi.fn().mockResolvedValue(TOOLS),
    };
    renderWithProviders(<ServedEndpointsPage search={{}} />, {
      client,
      projection: fullProjection(),
    });

    await screen.findByText('alpha');
    // The row Delete opens a confirm dialog; it stays low-emphasis in the table, with the
    // danger emphasis reserved for the dialog's own Delete button.
    const rowDelete = screen.getByRole('button', { name: 'Delete' });
    expect(rowDelete).toHaveClass('tai-btn-ghost');
    expect(rowDelete).not.toHaveClass('tai-btn-danger');
  });
});

describe('ServedEndpointsPage — the create form after its create', () => {
  async function sendByEnter() {
    const user = userEvent.setup();
    const create = heldWrite();
    const listSubMcp = vi.fn(() => Promise.resolve({}));
    renderWithProviders(<ServedEndpointsPage search={{}} />, {
      client: {
        listSubMcp,
        listTools: vi.fn().mockResolvedValue(TOOLS),
        createSubMcp: create.write,
      },
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('checkbox', { name: 'sum' }));
    const slug = screen.getByRole('textbox', { name: 'Slug' });
    await user.type(slug, 'beta{Enter}');
    expect(create.write).toHaveBeenCalledExactlyOnceWith('beta', ['sum'], 'http');
    return { user, create, listSubMcp, slug };
  }
  const created = { slug: 'beta', tools: ['sum'], transport: 'http' };

  it('stands whole with an edit made since the press, and is sent again', async () => {
    const { user, create, slug } = await sendByEnter();
    await user.type(slug, 'x');
    await create.land(created);
    expect(slug).toHaveValue('betax');
    expect(slug).toHaveFocus();
    expect(screen.getByRole('checkbox', { name: 'sum' })).toBeChecked();
    await user.keyboard('{Enter}');
    expect(create.write).toHaveBeenLastCalledWith('betax', ['sum'], 'http');
  });

  it('is emptied of what it sent, and keeps what is typed while the list is read again', async () => {
    const { user, create, listSubMcp, slug } = await sendByEnter();
    const reread = deferred<Record<string, never>>();
    listSubMcp.mockReturnValueOnce(reread.promise);
    await create.land(created);
    expect(slug).toHaveValue('');
    expect(screen.getByRole('checkbox', { name: 'sum' })).not.toBeChecked();

    await user.type(slug, 'next');
    await act(async () => {
      reread.resolve({});
      await reread.promise;
    });
    expect(slug).toHaveValue('next');
  });

  it('stands whole where the edit made since the press is a tool', async () => {
    const { user, create, slug } = await sendByEnter();
    await user.click(screen.getByRole('checkbox', { name: 'echo' }));
    await create.land(created);
    expect(slug).toHaveValue('beta');
    expect(screen.getByRole('checkbox', { name: 'sum' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'echo' })).toBeChecked();
  });
});
