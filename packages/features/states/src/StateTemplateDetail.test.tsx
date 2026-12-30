import {
  ApiError,
  apiRoutes,
  schemas,
  type StateTemplateDocument,
  type StateTemplateInstall,
} from '@tai42/api-client';
import { refocusWindow, settleReads, unheldLineEnds } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, type Mock, vi } from 'vitest';

import { StateTemplateDetail } from './StateTemplateDetail';
import {
  clickWhenInteractable,
  expectInScrollRegion,
  fullProjection,
  grantedProjection,
  renderWithFullAccess,
  renderWithProviders,
  sharedByAnother,
  type StubApiClient,
  unsharedOwnership,
} from './test-utils';

function doc(overrides: Partial<StateTemplateDocument> = {}): StateTemplateDocument {
  return {
    kind: 'state-template',
    name: 'tally',
    description: 'A running tally.',
    parameters: {
      ceiling: { schema: { type: 'number' }, default: 100 },
      floor: { schema: { type: 'number' } },
    },
    schema: { type: 'object', properties: { tally: { type: 'number' } } },
    regimes: [
      { path: ['tally'], regime: 'single' },
      { path: [], regime: 'free' },
    ],
    reads: 'free',
    declarations: {
      schema: { type: 'object', properties: { tally: { type: 'number' } } },
      check: { content: '.tally >= 0' },
    },
    trace: { enabled: false },
    template_jq: {
      current: {
        description: 'the head',
        purpose: 'input',
        params: ['as_of'],
        reads: [],
        writes: [],
        jq: { content: '.tally' },
      },
      bump: {
        description: 'add',
        purpose: 'update',
        params: ['amount'],
        reads: [],
        writes: [['tally']],
        jq: { content: '[{op:"inc"}]' },
      },
    },
    reconcile: null,
    ...overrides,
  };
}

/** The template as `GET /api/state-templates/{name}` answers it: the document and no jq file. */
function stored(overrides: Partial<StateTemplateDocument> = {}): StateTemplateInstall {
  return { document: doc(overrides), jq: null };
}

/** The template's catalog row, where its ownership is served. */
function catalogRow(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...doc(),
    attached_to_own: 0,
    attached_to_others: 0,
    delete_refusal: null,
    shipped_default: false,
    ...unsharedOwnership,
    ...over,
  };
}

/** The screen's two reads: the document, and the catalog. */
function reads(getStateTemplate: Mock, row = catalogRow()): StubApiClient {
  return { getStateTemplate, listStateTemplates: vi.fn().mockResolvedValue([row]) };
}

describe('StateTemplateDetail', () => {
  it('renders the Template tab: fields, write policies, check and parameters', async () => {
    const client = reads(vi.fn().mockResolvedValue(stored()));
    renderWithProviders(<StateTemplateDetail writeEnds={unheldLineEnds} name="tally" />, {
      client,
    });
    await screen.findByTestId('state-template-detail');
    expect(screen.getByText('Fields')).toBeInTheDocument();
    expect(screen.getByText('Write policies')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Regime' })).toBeInTheDocument();
    expect(screen.getByText('single')).toBeInTheDocument();
    expect(screen.getByText('(root)')).toBeInTheDocument();
    expect(screen.getByText('Check')).toBeInTheDocument();
    expect(screen.getByText('Parameters')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Schema' })).toBeInTheDocument();
    expect(screen.getByText('ceiling')).toBeInTheDocument();
    expect(screen.getByText('100')).toBeInTheDocument();
    // A parameter with no default reads "—", never a null.
    const floorRow = screen.getByText('floor').closest('tr');
    expect(floorRow).not.toBeNull();
    expect(floorRow?.textContent).toContain('—');
    expect(floorRow?.textContent).not.toContain('null');
    expect(screen.getByTestId('template-trace')).toHaveTextContent('Trace writes: Off');
  });

  it('scrolls each table of the Template tab in its own named region', async () => {
    const client = reads(vi.fn().mockResolvedValue(stored()));
    renderWithProviders(<StateTemplateDetail writeEnds={unheldLineEnds} name="tally" />, {
      client,
    });
    const regime = await screen.findByRole('columnheader', { name: 'Regime' });
    expectInScrollRegion(regime.closest('table') as HTMLElement, 'Write policies');
    const schema = screen.getByRole('columnheader', { name: 'Schema' });
    expectInScrollRegion(schema.closest('table') as HTMLElement, 'Parameters');
  });

  it('joins a nested regime path and shows traced writes', async () => {
    const client = reads(
      vi.fn().mockResolvedValue(
        stored({
          regimes: [{ path: ['a', '*', 'b'], regime: 'composing' }],
          trace: { enabled: true },
        }),
      ),
    );
    renderWithProviders(<StateTemplateDetail writeEnds={unheldLineEnds} name="tally" />, {
      client,
    });
    await screen.findByTestId('state-template-detail');
    expect(screen.getByText('a / * / b')).toBeInTheDocument();
    expect(screen.getByText('composing')).toBeInTheDocument();
    expect(screen.getByTestId('template-trace')).toHaveTextContent('Trace writes: On');
  });

  it('shows a free read policy and what it allows', async () => {
    const client = reads(vi.fn().mockResolvedValue(stored()));
    renderWithProviders(<StateTemplateDetail writeEnds={unheldLineEnds} name="tally" />, {
      client,
    });
    await screen.findByTestId('state-template-detail');
    expect(screen.getByRole('heading', { name: 'Read policy' })).toBeInTheDocument();
    expect(screen.getByTestId('template-reads')).toHaveTextContent('Reads: free');
    expect(
      screen.getByText(
        "Any jq may read this template's records, a binding's custom injection and update jq included.",
      ),
    ).toBeInTheDocument();
  });

  it('shows a programs read policy and that custom binding jq is refused', async () => {
    const client = reads(vi.fn().mockResolvedValue(stored({ reads: 'programs' })));
    renderWithProviders(<StateTemplateDetail writeEnds={unheldLineEnds} name="tally" />, {
      client,
    });
    await screen.findByTestId('state-template-detail');
    expect(screen.getByTestId('template-reads')).toHaveTextContent('Reads: programs');
    expect(
      screen.getByText(
        "Only this template's own programs read and change its records. A binding with a custom injection or update jq on a state that holds this template is refused.",
      ),
    ).toBeInTheDocument();
  });

  it('shows the read policy when the template declares no write policies', async () => {
    const client = reads(vi.fn().mockResolvedValue(stored({ regimes: [], reads: 'programs' })));
    renderWithProviders(<StateTemplateDetail writeEnds={unheldLineEnds} name="tally" />, {
      client,
    });
    await screen.findByTestId('state-template-detail');
    expect(screen.queryByText('Write policies')).not.toBeInTheDocument();
    expect(screen.getByTestId('template-reads')).toHaveTextContent('Reads: programs');
  });

  it('parses a served document so a parameter without a default stays without one', () => {
    const served = schemas.stateTemplateDocument.parse({
      name: 'tally',
      schema: { type: 'object' },
      parameters: { floor: { schema: { type: 'number' } }, nil: { schema: {}, default: null } },
    });
    expect(Object.keys(served.parameters.floor ?? {})).not.toContain('default');
    expect(Object.keys(served.parameters.nil ?? {})).toContain('default');
    expect(served.trace).toBeUndefined();
  });

  it('renders a stored-reference fragment schema as a read-only reference', async () => {
    const client = reads(
      vi
        .fn()
        .mockResolvedValue(stored({ schema: { id: 'prefs-schema', kwargs: { locale: 'en' } } })),
    );
    renderWithProviders(<StateTemplateDetail writeEnds={unheldLineEnds} name="tally" />, {
      client,
    });
    await screen.findByTestId('state-template-detail');
    expect(screen.getByText('Stored template')).toBeInTheDocument();
    expect(screen.getByText('prefs-schema')).toBeInTheDocument();
    // The render parameters are shown, and the source is named (a template serves no resolved
    // schema, so the note states the schema is rendered from the template).
    expect(screen.getByText('locale')).toBeInTheDocument();
    expect(screen.getByText('The schema is rendered from this template.')).toBeInTheDocument();
  });

  it('renders a fragment schema written as template text', async () => {
    const content = '{"type":"object","properties":{{ fields | tojson }}}';
    const client = reads(
      vi.fn().mockResolvedValue(stored({ schema: { content, kwargs: { locale: 'en' } } })),
    );
    renderWithProviders(<StateTemplateDetail writeEnds={unheldLineEnds} name="tally" />, {
      client,
    });
    await screen.findByTestId('state-template-detail');
    expect(screen.getByRole('heading', { name: 'Fields' })).toBeInTheDocument();
    expect(screen.getByText('Template text')).toBeInTheDocument();
    expect(screen.getByText(content)).toBeInTheDocument();
    expect(screen.getByText('locale')).toBeInTheDocument();
  });

  it('lists template jq by name, purpose, description and params/writes on the Jq tab', async () => {
    const user = userEvent.setup({ delay: null });
    const client = reads(vi.fn().mockResolvedValue(stored()));
    renderWithProviders(<StateTemplateDetail writeEnds={unheldLineEnds} name="tally" />, {
      client,
    });
    await screen.findByTestId('state-template-detail');
    await user.click(screen.getByRole('tab', { name: 'Jq' }));
    expect(screen.getByText('current')).toBeInTheDocument();
    expect(screen.getByText('input')).toBeInTheDocument();
    expect(screen.getByText('update')).toBeInTheDocument();
    // The input jq shows its params; the update jq shows its writes.
    expect(screen.getByText('as_of')).toBeInTheDocument();
    expect(screen.getAllByText('tally').length).toBeGreaterThan(0);
    // Each row's jq is behind a keyboard-native disclosure.
    expect(screen.getByLabelText('Show jq for bump')).toBeInTheDocument();
  });

  it('scrolls the Jq tab table in its own named region', async () => {
    const user = userEvent.setup({ delay: null });
    const client = reads(vi.fn().mockResolvedValue(stored()));
    renderWithProviders(<StateTemplateDetail writeEnds={unheldLineEnds} name="tally" />, {
      client,
    });
    await screen.findByTestId('state-template-detail');
    await user.click(screen.getByRole('tab', { name: 'Jq' }));
    expectInScrollRegion(screen.getByRole('table'), 'Template jq');
  });

  it('shows the empty jq state when the template declares none', async () => {
    const user = userEvent.setup({ delay: null });
    const client = reads(vi.fn().mockResolvedValue(stored({ template_jq: null })));
    renderWithProviders(<StateTemplateDetail writeEnds={unheldLineEnds} name="tally" />, {
      client,
    });
    await screen.findByTestId('state-template-detail');
    await user.click(screen.getByRole('tab', { name: 'Jq' }));
    expect(screen.getByText('No template jq')).toBeInTheDocument();
  });

  it('shows a not-found empty state on a 404', async () => {
    const client = reads(vi.fn().mockRejectedValue(new ApiError('nope', 404)));
    renderWithProviders(<StateTemplateDetail writeEnds={unheldLineEnds} name="ghost" />, {
      client,
    });
    await waitFor(() => {
      expect(screen.getByText("No template named 'ghost'")).toBeInTheDocument();
    });
  });

  it("says a template gone missing on a re-read by its own state, never on the screen's line", async () => {
    const client = reads(
      vi.fn().mockResolvedValueOnce(stored()).mockRejectedValue(new ApiError('nope', 404)),
    );
    renderWithProviders(<StateTemplateDetail writeEnds={unheldLineEnds} name="tally" />, {
      client,
    });
    await screen.findByTestId('state-template-detail');
    refocusWindow();
    expect(await screen.findByText("No template named 'tally'")).toBeInTheDocument();
    expect(screen.queryByText(/^Could not refresh/)).toBeNull();
  });

  it('shows the error state on a non-404 failure', async () => {
    const client = reads(vi.fn().mockRejectedValue(new Error('boom')));
    renderWithProviders(<StateTemplateDetail writeEnds={unheldLineEnds} name="tally" />, {
      client,
    });
    await waitFor(() => {
      expect(screen.getByText("Couldn't load this template.")).toBeInTheDocument();
    });
  });
});

describe('StateTemplateDetail ownership', () => {
  const SHARE = 'Share state template tally';
  const canShare = grantedProjection(apiRoutes.post_api_state_templates_name_share);

  it.each([
    ['its owner', canShare, unsharedOwnership, true],
    ['a sharee', canShare, sharedByAnother, false],
    ['an administrator who does not own it', fullProjection(), sharedByAnother, false],
    ['an owner whose role only reads', fullProjection({ admin: false }), unsharedOwnership, false],
  ])('offers %s Share… only where they may share it', async (_who, projection, owned, offered) => {
    renderWithProviders(<StateTemplateDetail writeEnds={unheldLineEnds} name="tally" />, {
      client: reads(vi.fn().mockResolvedValue(stored()), catalogRow(owned)),
      projection,
    });
    expect(
      await screen.findByText(owned.shared_with === null ? 'Private' : 'Shared with 1'),
    ).toBeInTheDocument();
    await settleReads();
    expect(screen.queryByRole('button', { name: SHARE }) !== null).toBe(offered);
  });

  it('shares the template from its header and says what a share gives', async () => {
    const user = userEvent.setup({ delay: null });
    const shareStateTemplate = vi.fn().mockResolvedValue({});
    renderWithFullAccess(<StateTemplateDetail writeEnds={unheldLineEnds} name="tally" />, {
      client: {
        getStateTemplate: vi.fn().mockResolvedValue(stored()),
        listStateTemplates: vi
          .fn()
          .mockResolvedValueOnce([catalogRow()])
          .mockResolvedValue([catalogRow({ visibility: 'shared', shared_with: '*' })]),
        shareStateTemplate,
      },
    });
    await user.click(await screen.findByRole('button', { name: SHARE }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(
      dialog.getByText(
        /^Sharing a state template lets others attach it on their states; it cannot be deleted while one holds it\./,
      ),
    ).toBeInTheDocument();
    await clickWhenInteractable(user, dialog.getByRole('button', { name: 'Share' }));
    await waitFor(() => {
      expect(shareStateTemplate).toHaveBeenCalledWith('tally', { with: '*' });
    });
    expect(await screen.findByText('Shared')).toBeInTheDocument();
  });

  it('unshares the template', async () => {
    const user = userEvent.setup({ delay: null });
    const unshareStateTemplate = vi.fn().mockResolvedValue({});
    renderWithFullAccess(<StateTemplateDetail writeEnds={unheldLineEnds} name="tally" />, {
      client: {
        ...reads(
          vi.fn().mockResolvedValue(stored()),
          catalogRow({ visibility: 'shared', shared_with: '*' }),
        ),
        unshareStateTemplate,
      },
    });
    await user.click(await screen.findByRole('button', { name: SHARE }));
    const dialog = within(await screen.findByRole('dialog'));
    await clickWhenInteractable(user, dialog.getByRole('button', { name: 'Unshare' }));
    await waitFor(() => {
      expect(unshareStateTemplate).toHaveBeenCalledWith('tally');
    });
  });

  it('shows the document over a failed catalog read, says it, and reads it again on Retry', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithFullAccess(<StateTemplateDetail writeEnds={unheldLineEnds} name="tally" />, {
      client: {
        getStateTemplate: vi.fn().mockResolvedValue(stored()),
        listStateTemplates: vi
          .fn()
          .mockRejectedValueOnce(new ApiError('catalog down', 502))
          .mockResolvedValue([catalogRow()]),
      },
    });
    expect(await screen.findByText('catalog down')).toBeInTheDocument();
    expect(screen.getByText('Fields')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Private')).toBeInTheDocument();
    expect(screen.queryByText('catalog down')).toBeNull();
  });
});
