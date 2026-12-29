import { type ApiClient, ApiError, type SettingsSchema } from '@tai42/api-client';
import {
  failureWithRoll,
  heldWrite,
  refocusWindow,
  reportHeading,
  ROLL_FAILURE_HEADING,
  ROLL_FAILURE_MESSAGE,
  settleReads,
  unheldLineEnds,
} from '@tai42/test-support';
import { QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ProfilesTab } from './ProfilesTab';
import { fullProjection, renderWithProviders } from './test-utils';

// -- fixtures ----------------------------------------------------------------

function schemaFixture(): SettingsSchema {
  return {
    groups: [
      {
        name: 'AppSettings',
        module: 'tai42_app.settings',
        qualname: 'tai42_app.settings.AppSettings',
        fields: [
          {
            name: 'openai_key',
            env_var: 'OWNED_SECRET',
            accepted_env_vars: ['OWNED_SECRET'],
            key_material: false,
            names_stored_refs: false,
            reload_class: 'hot',
            type: 'string',
            default: null,
            required: false,
            secret: true,
            description: null,
            nested_group: null,
            default_namespace_var: null,
            own_of: null,
            value: null,
            value_source: 'field_default',
          },
        ],
      },
    ],
  };
}

function profilesFixture(): { name: string; description: string }[] {
  return [
    { name: 'prod', description: 'Production settings' },
    { name: 'dev', description: 'Local dev settings' },
  ];
}

/** A diff with one key of each change, a recycle key among them. */
function cleanDiff(): {
  added: string[];
  removed: string[];
  changed: { key: string; old: string; new: string }[];
  recycle_keys: string[];
} {
  return {
    added: ['NEW_KEY'],
    removed: ['OLD_KEY'],
    changed: [{ key: 'API_TOKEN', old: 'old-secret', new: 'new-secret' }],
    recycle_keys: ['TAI_DEFAULT_REDIS_URL'],
  };
}

/** The apply report — a recycled target with a joined fresh life on its slot name, a
 * self-deferred applier line, empty refused, a lone-worker fanout. */
function applyReport(): ReturnType<ApiClient['applySettingsProfile']> {
  return Promise.resolve({
    span_release_error: null,
    roll_deferred: false,
    roll_deferred_to: null,
    hot: ['APP_TITLE'],
    recycle: [
      {
        detail: null,
        name: 'serve-1',
        kind: 'serve',
        status: 'recycled',
        generation_before: 4,
        keys: ['TAI_DEFAULT_REDIS_URL'],
      },
      {
        detail: null,
        name: 'serve-2',
        kind: 'serve',
        status: 'self-deferred',
        generation_before: 2,
        keys: ['TAI_DEFAULT_REDIS_URL'],
      },
    ],
    skipped: [],
    fresh: [{ name: 'serve-1', kind: 'serve', generation: 5 }],
    refused: [] as string[],
    recycle_stopped: null,
    awaiting_respawn: [],
    fanout: {
      mode: 'local-only' as const,
      note: 'no worker bus configured; only this worker reloaded',
    },
  });
}

function fleetFanoutWithTimedOutRow() {
  return {
    mode: 'fleet' as const,
    op: 'reload_config',
    reachable: true,
    local_only: false,
    error: null,
    results: [
      {
        name: 'serve-1',
        outcome: 'timed_out' as const,
        payload: null,
        error: null,
        detail: 'no reply in time',
      },
    ],
  };
}

interface Stub {
  readonly listSettingsProfiles?: ApiClient['listSettingsProfiles'];
  readonly getSettingsSchema?: ApiClient['getSettingsSchema'];
  readonly getSettingsProfile?: ApiClient['getSettingsProfile'];
  readonly diffSettingsProfile?: ApiClient['diffSettingsProfile'];
  readonly applySettingsProfile?: ApiClient['applySettingsProfile'];
  readonly listSettingsProfileVersions?: ApiClient['listSettingsProfileVersions'];
  readonly getSettingsProfileVersion?: ApiClient['getSettingsProfileVersion'];
  readonly rollbackSettingsProfile?: ApiClient['rollbackSettingsProfile'];
}

function stubClient(methods: Stub): ApiClient {
  return {
    listSettingsProfiles: vi.fn(() => Promise.resolve(profilesFixture())),
    getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
    ...methods,
  } as unknown as ApiClient;
}

// -- diff --------------------------------------------------------------------

describe('ProfilesTab — the diff through a re-read', () => {
  it("keeps the diff over a failed re-read, said on the diff dialog's line", async () => {
    const user = userEvent.setup();
    let down = false;
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        diffSettingsProfile: vi.fn(() =>
          down ? Promise.reject(new ApiError('diff down', 502)) : Promise.resolve(cleanDiff()),
        ),
      }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Diff profile prod' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByTestId('diff-row-API_TOKEN')).toBeInTheDocument();
    down = true;
    refocusWindow();
    expect(
      await within(dialog).findByText('Could not refresh diff — prod: diff down'),
    ).toBeInTheDocument();
    expect(within(dialog).getByTestId('diff-recycle')).toBeInTheDocument();
  });

  it("keeps the reviewed diff over a failed re-read with Apply held, said on the apply dialog's line", async () => {
    const user = userEvent.setup();
    let down = false;
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        diffSettingsProfile: vi.fn(() =>
          down ? Promise.reject(new ApiError('diff down', 502)) : Promise.resolve(cleanDiff()),
        ),
      }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Apply profile prod' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByTestId('diff-recycle')).toBeInTheDocument();
    down = true;
    refocusWindow();
    expect(
      await within(dialog).findByText('Could not refresh apply profile — prod: diff down'),
    ).toBeInTheDocument();
    expect(within(dialog).getByTestId('diff-recycle')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Apply profile' })).toBeDisabled();
  });
});

describe('ProfilesTab — diff preview', () => {
  it('masks changed values and calls out recycle keys', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({ diffSettingsProfile: vi.fn(() => Promise.resolve(cleanDiff())) }),
      projection: fullProjection(),
    });

    await user.click(await screen.findByRole('button', { name: 'Diff profile prod' }));

    // The real changed values never reach the DOM — only the masked stand-ins.
    await waitFor(() => {
      expect(screen.getByTestId('diff-row-API_TOKEN')).toBeInTheDocument();
    });
    expect(screen.queryByText(/old-secret/)).not.toBeInTheDocument();
    expect(screen.queryByText(/new-secret/)).not.toBeInTheDocument();
    // The recycle-class key is called out.
    expect(screen.getByTestId('diff-recycle')).toHaveTextContent('TAI_DEFAULT_REDIS_URL');
  });
});

// -- apply -------------------------------------------------------------------

describe('ProfilesTab — apply', () => {
  it('cannot be left while the apply runs, its button keeping the focus, and shows its report', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const apply = heldWrite();
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        diffSettingsProfile: vi.fn(() => Promise.resolve(cleanDiff())),
        applySettingsProfile: apply.write,
      }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Apply profile prod' }));
    await screen.findByTestId('diff-recycle');
    const button = screen.getByRole('button', { name: 'Apply profile' });
    await user.click(button);
    expect(button).toHaveAccessibleName('Applying…');
    expect(button).not.toHaveAttribute('disabled');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveFocus();
    await user.click(button);
    expect(apply.write).toHaveBeenCalledTimes(1);

    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await apply.land(await applyReport());
    expect(screen.getByTestId('apply-report')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows what is added, removed and changed, masked, before the apply', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({ diffSettingsProfile: vi.fn(() => Promise.resolve(cleanDiff())) }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Apply profile prod' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(await dialog.findByTestId('diff-row-API_TOKEN')).toHaveTextContent('changed');
    expect(dialog.getByTestId('diff-row-NEW_KEY')).toHaveTextContent('added');
    expect(dialog.getByTestId('diff-row-OLD_KEY')).toHaveTextContent('removed');
    expect(dialog.queryByText(/old-secret|new-secret/)).toBeNull();
  });

  it('holds Back while the apply runs, then shows its report', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const apply = heldWrite();
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        diffSettingsProfile: vi.fn(() => Promise.resolve(cleanDiff())),
        applySettingsProfile: apply.write,
      }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Apply profile prod' }));
    await screen.findByTestId('diff-recycle');
    const restored = vi.spyOn(window.history, 'pushState');
    const replayed = vi.spyOn(window.history, 'go');
    window.dispatchEvent(new Event('popstate'));
    expect(restored).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Apply profile' }));
    window.dispatchEvent(new Event('popstate'));
    expect(restored).toHaveBeenCalledExactlyOnceWith(null, '', window.location.href);
    await settleReads();
    expect(replayed).not.toHaveBeenCalled();
    await apply.land(await applyReport());
    expect(screen.getByTestId('apply-report')).toBeInTheDocument();
    window.dispatchEvent(new Event('popstate'));
    expect(restored).toHaveBeenCalledTimes(1);
    restored.mockRestore();
    replayed.mockRestore();
  });

  it('holds Apply on a second opening over the earlier diff until this opening has read its own', async () => {
    const user = userEvent.setup();
    let answer: () => void = () => undefined;
    const diffSettingsProfile = vi
      .fn<ApiClient['diffSettingsProfile']>()
      .mockResolvedValueOnce(cleanDiff())
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            answer = () => {
              resolve({ ...cleanDiff(), added: ['LATER_KEY'] });
            };
          }),
      );
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({ diffSettingsProfile }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Apply profile prod' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Apply profile' })).toBeEnabled();
    });
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Apply profile prod' }));
    await settleReads();
    expect(screen.getByTestId('diff-recycle')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply profile' })).toBeDisabled();
    act(() => {
      answer();
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Apply profile' })).toBeEnabled();
    });
    expect(screen.getByTestId('diff-row-LATER_KEY')).toBeInTheDocument();
  });

  it('can be left once the apply is refused', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        diffSettingsProfile: vi.fn(() => Promise.resolve(cleanDiff())),
        applySettingsProfile: vi.fn().mockRejectedValue(new ApiError('fleet busy', 409)),
      }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Apply profile prod' }));
    await screen.findByTestId('diff-recycle');
    await user.click(screen.getByRole('button', { name: 'Apply profile' }));
    expect(await screen.findByText('fleet busy')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it("shows the server's refusal with its reason and lets the apply be pressed again", async () => {
    const user = userEvent.setup();
    const reason =
      'Refusing this settings profile: it changes bus-reaching key(s): TAI_DEFAULT_REDIS_URL.';
    const applySettingsProfile = vi
      .fn<ApiClient['applySettingsProfile']>()
      .mockRejectedValueOnce(new ApiError(reason, 400))
      .mockImplementationOnce(applyReport);
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        diffSettingsProfile: vi.fn(() => Promise.resolve(cleanDiff())),
        applySettingsProfile,
      }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Apply profile prod' }));
    const dialog = within(await screen.findByRole('dialog'));
    await dialog.findByTestId('diff-recycle');
    await user.click(dialog.getByRole('button', { name: 'Apply profile' }));

    expect((await dialog.findByText(reason)).closest('[role="alert"]')).not.toBeNull();
    expect(dialog.getByTestId('diff-row-API_TOKEN')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    const again = dialog.getByRole('button', { name: 'Apply profile' });
    expect(again).toBeEnabled();
    await user.click(again);

    expect(await dialog.findByTestId('apply-report')).toBeInTheDocument();
    expect(dialog.queryByText(reason)).toBeNull();
    expect(applySettingsProfile).toHaveBeenCalledTimes(2);
  });

  it('applies after review and renders the report (recycle lives + self-deferred line)', async () => {
    const user = userEvent.setup();
    const applySettingsProfile = vi.fn(() => applyReport());
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        diffSettingsProfile: vi.fn(() => Promise.resolve(cleanDiff())),
        applySettingsProfile,
      }),
      projection: fullProjection(),
    });

    await user.click(await screen.findByRole('button', { name: 'Apply profile prod' }));
    // The review shows the diff callouts; apply is enabled (no refusal).
    const apply = await screen.findByRole('button', { name: 'Apply profile' });
    await waitFor(() => {
      expect(apply).toBeEnabled();
    });
    await user.click(apply);

    const report = await screen.findByTestId('apply-report');
    expect(applySettingsProfile).toHaveBeenCalledWith('prod');
    // Hot-swapped keys, and the applier's OWN self-deferred recycle line.
    expect(within(report).getByText('APP_TITLE')).toBeInTheDocument();
    const recycle = within(report).getByTestId('apply-recycle');
    expect(recycle).toHaveTextContent('self-deferred');
    expect(recycle).toHaveTextContent('serve-1');
    // The recycled target's generation_before renders; a fresh life sharing its NAME is
    // joined for display only as `life N to M` (never a successor claim).
    expect(recycle).toHaveTextContent('life 4 to 5');
    // serve-2 (the self-deferred applier) has no joined fresh life — its own life shows.
    // Scope to serve-2's OWN row so the assertion can't pass on another row's text.
    const serve2Row = within(recycle).getByText('serve-2').closest('li') as HTMLElement;
    expect(within(serve2Row).getByText('life 2')).toBeInTheDocument();
  });

  it('shows an apply refused while an MCP server is still starting as that start, not an error', async () => {
    const user = userEvent.setup();
    const message =
      "tool selection of 'relay' cannot be checked: the server did not list its tools: MCP server 'relay' start still in progress after 10s; it continues up to the start budget 60s";
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        diffSettingsProfile: vi.fn(() => Promise.resolve(cleanDiff())),
        applySettingsProfile: vi.fn(() =>
          Promise.reject(new ApiError(message, 503, 'mcp-server-starting')),
        ),
      }),
      projection: fullProjection(),
    });

    await user.click(await screen.findByRole('button', { name: 'Apply profile prod' }));
    const apply = await screen.findByRole('button', { name: 'Apply profile' });
    await waitFor(() => {
      expect(apply).toBeEnabled();
    });
    await user.click(apply);

    const refusal = await screen.findByText('An MCP server is still starting');
    const block = refusal.closest('[role="alert"]');
    expect(block).toHaveClass('tai-warn-state');
    expect(block).toHaveTextContent(message);
    expect(block).toHaveTextContent('Nothing was changed. Try again once it has started.');
    expect(screen.queryByText('Something went wrong')).toBeNull();
  });

  it.each<[string, string, string[]]>([
    ['recycled', 'recycled', []],
    ['deferred its restart', 'self-deferred', []],
  ])(
    'does not list a worker the flat roll says %s as not converged',
    async (_c, status, skipped) => {
      const user = userEvent.setup();
      const applySettingsProfile = vi.fn(() =>
        applyReport().then((report) => ({
          ...report,
          recycle: [
            {
              detail: null,
              name: 'serve-1',
              kind: 'serve',
              status,
              generation_before: 3,
              keys: ['TAI_DEFAULT_REDIS_URL'],
            },
          ],
          skipped,
          fanout: fleetFanoutWithTimedOutRow(),
        })),
      );
      renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
        client: stubClient({
          diffSettingsProfile: vi.fn(() => Promise.resolve(cleanDiff())),
          applySettingsProfile,
        }),
        projection: fullProjection(),
      });

      await user.click(await screen.findByRole('button', { name: 'Apply profile prod' }));
      const apply = await screen.findByRole('button', { name: 'Apply profile' });
      await waitFor(() => {
        expect(apply).toBeEnabled();
      });
      await user.click(apply);

      const report = await screen.findByTestId('apply-report');
      expect(within(report).queryByText(/did not converge/)).toBeNull();
      expect(within(report).getByTestId('apply-recycle')).toHaveTextContent('serve-1');
    },
  );

  it('does not list a worker the flat `skipped` names as not converged', async () => {
    const user = userEvent.setup();
    const applySettingsProfile = vi.fn(() =>
      applyReport().then((report) => ({
        ...report,
        recycle: [],
        skipped: ['serve-1'],
        fanout: fleetFanoutWithTimedOutRow(),
      })),
    );
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        diffSettingsProfile: vi.fn(() => Promise.resolve(cleanDiff())),
        applySettingsProfile,
      }),
      projection: fullProjection(),
    });

    await user.click(await screen.findByRole('button', { name: 'Apply profile prod' }));
    const apply = await screen.findByRole('button', { name: 'Apply profile' });
    await waitFor(() => {
      expect(apply).toBeEnabled();
    });
    await user.click(apply);

    const report = await screen.findByTestId('apply-report');
    expect(within(report).queryByText(/did not converge/)).toBeNull();
    expect(within(report).getByText('No worker was recycled.')).toBeInTheDocument();
  });

  it('renders a fresh life on a DIFFERENT name un-joined, on its own row (no successor claim)', async () => {
    const user = userEvent.setup();
    const applySettingsProfile = vi.fn(() =>
      Promise.resolve({
        hot: [],
        recycle: [
          {
            detail: null,
            name: 'serve-1',
            kind: 'serve',
            status: 'recycled',
            generation_before: 3,
            keys: ['TAI_DEFAULT_REDIS_URL'],
          },
        ],
        // The fresh life carries a DIFFERENT name than the recycled target: it is not
        // joined onto that row, it renders on its own under Fresh lives.
        skipped: [],
        fresh: [{ name: 'serve-9', kind: 'serve', generation: 1 }],
        refused: [] as string[],
        recycle_stopped: null,
        awaiting_respawn: [],
        span_release_error: null,
        roll_deferred: false,
        roll_deferred_to: null,
        fanout: { mode: 'local-only' as const, note: 'only this worker reloaded' },
      }),
    );
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        diffSettingsProfile: vi.fn(() => Promise.resolve(cleanDiff())),
        applySettingsProfile,
      }),
      projection: fullProjection(),
    });

    await user.click(await screen.findByRole('button', { name: 'Apply profile prod' }));
    const apply = await screen.findByRole('button', { name: 'Apply profile' });
    await waitFor(() => {
      expect(apply).toBeEnabled();
    });
    await user.click(apply);

    const report = await screen.findByTestId('apply-report');
    // The recycled target shows its own life, NOT joined to the differently-named fresh life.
    const recycle = within(report).getByTestId('apply-recycle');
    expect(recycle).toHaveTextContent('life 3');
    expect(recycle).not.toHaveTextContent('life 3 to');
    // The fresh life renders on its own row under Fresh lives.
    const fresh = within(report).getByTestId('apply-fresh');
    expect(fresh).toHaveTextContent('serve-9');
    expect(fresh).toHaveTextContent('life 1');
  });

  it('renders a populated refused section when the apply refuses', async () => {
    const user = userEvent.setup();
    const applySettingsProfile = vi.fn(() =>
      Promise.resolve({
        hot: [],
        recycle: [],
        skipped: [],
        fresh: [],
        refused: ['TAI_APP_PROVIDERS'],
        recycle_stopped: null,
        awaiting_respawn: [],
        span_release_error: null,
        roll_deferred: false,
        roll_deferred_to: null,
        fanout: { mode: 'local-only' as const, note: 'only this worker reloaded' },
      }),
    );
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        diffSettingsProfile: vi.fn(() => Promise.resolve(cleanDiff())),
        applySettingsProfile,
      }),
      projection: fullProjection(),
    });

    await user.click(await screen.findByRole('button', { name: 'Apply profile prod' }));
    await user.click(await screen.findByRole('button', { name: 'Apply profile' }));

    const refused = await screen.findByTestId('apply-refused');
    expect(refused).toHaveTextContent('TAI_APP_PROVIDERS');
  });

  it('reverts the last apply by applying the reserved @previous profile', async () => {
    const user = userEvent.setup();
    const applySettingsProfile = vi.fn(() => applyReport());
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        diffSettingsProfile: vi.fn(() => Promise.resolve(cleanDiff())),
        applySettingsProfile,
      }),
      projection: fullProjection(),
    });

    await user.click(await screen.findByRole('button', { name: 'Revert last apply' }));
    const apply = await screen.findByRole('button', { name: 'Apply profile' });
    await waitFor(() => {
      expect(apply).toBeEnabled();
    });
    await user.click(apply);

    await waitFor(() => {
      expect(applySettingsProfile).toHaveBeenCalledWith('@previous');
    });
  });

  it('invalidates the live env-config cache on apply', async () => {
    const user = userEvent.setup();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        diffSettingsProfile: vi.fn(() => Promise.resolve(cleanDiff())),
        applySettingsProfile: vi.fn(() => applyReport()),
      }),
      projection: fullProjection(),
      queryClient,
    });

    await user.click(await screen.findByRole('button', { name: 'Apply profile prod' }));
    const apply = await screen.findByRole('button', { name: 'Apply profile' });
    await waitFor(() => {
      expect(apply).toBeEnabled();
    });
    await user.click(apply);

    await screen.findByTestId('apply-report');
    // A full-replace apply moves the live deployment env — its cache must be invalidated.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['env-config'] });
  });
});

// -- version history ---------------------------------------------------------

describe('ProfilesTab — version history', () => {
  function versionsMeta(): {
    version: number;
    tags: string[];
    created_at: string;
    is_current: boolean;
  }[] {
    return [
      { version: 2, tags: [], created_at: '2026-08-07T00:00:00Z', is_current: true },
      { version: 1, tags: ['seed'], created_at: '2026-08-06T00:00:00Z', is_current: false },
    ];
  }
  function versionBody(version: number): {
    version: number;
    tags: string[];
    created_at: string;
    is_current: boolean;
    body: { description: string; env: Record<string, string>; secret_keys: string[] };
  } {
    return {
      version,
      tags: version === 1 ? ['seed'] : [],
      created_at: version === 2 ? '2026-08-07T00:00:00Z' : '2026-08-06T00:00:00Z',
      is_current: version === 2,
      body: {
        description: 'Production settings',
        env: { API_TOKEN: 'historic-secret', PLAIN: 'kept' },
        secret_keys: ['API_TOKEN'],
      },
    };
  }

  it("keeps the versions over a failed re-read, said on the history dialog's line", async () => {
    const user = userEvent.setup();
    let down = false;
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        listSettingsProfileVersions: vi.fn(() =>
          down
            ? Promise.reject(new ApiError('history down', 502))
            : Promise.resolve(versionsMeta()),
        ),
        getSettingsProfileVersion: vi.fn((_name: string, version: number) =>
          Promise.resolve(versionBody(version)),
        ),
      }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Version history for prod' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByTestId('version-row-2')).toBeInTheDocument();
    down = true;
    refocusWindow();
    expect(
      await within(dialog).findByText('Could not refresh profile versions — prod: history down'),
    ).toBeInTheDocument();
    expect(within(dialog).getByTestId('version-row-1')).toBeInTheDocument();
  });

  it('lists versions with masked bodies and rolls back', async () => {
    const user = userEvent.setup();
    const rollbackSettingsProfile = vi.fn(() => Promise.resolve({ ok: true as const, version: 1 }));
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        listSettingsProfileVersions: vi.fn(() => Promise.resolve(versionsMeta())),
        getSettingsProfileVersion: vi.fn((_name: string, version: number) =>
          Promise.resolve(versionBody(version)),
        ),
        rollbackSettingsProfile,
      }),
      projection: fullProjection(),
    });

    await user.click(await screen.findByRole('button', { name: 'Version history for prod' }));

    expect(await screen.findByTestId('version-row-2')).toBeInTheDocument();
    expect(screen.getByTestId('version-row-1')).toBeInTheDocument();
    // The secret env value is masked in the history body — never rendered in clear.
    await waitFor(() => {
      expect(screen.queryByText('historic-secret')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Roll back to version 1' }));
    await user.click(screen.getByRole('button', { name: 'Roll back' }));
    await waitFor(() => {
      expect(rollbackSettingsProfile).toHaveBeenCalledWith('prod', 1);
    });
  });

  it('compares a secret whose value differs as changed, and one that is equal as no difference, all masked', async () => {
    const user = userEvent.setup();
    const values: Record<number, string> = {
      1: 'first-secret',
      2: 'second-secret',
      3: 'first-secret',
    };
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        listSettingsProfileVersions: vi.fn(() =>
          Promise.resolve([{ ...versionBody(2), version: 3 }, versionBody(1), versionBody(2)]),
        ),
        getSettingsProfileVersion: vi.fn((_name: string, version: number) => {
          const row = versionBody(version);
          const env = { ...row.body.env, API_TOKEN: values[version] ?? '' };
          return Promise.resolve({ ...row, body: { ...row.body, env } });
        }),
      }),
      projection: fullProjection(),
    });
    const compare = async (from: number, to: number): Promise<HTMLElement> => {
      for (const version of [from, to]) {
        await user.click(
          await screen.findByRole('button', { name: `Compare version ${String(version)}` }),
        );
      }
      return screen.findByRole('dialog', { name: /compared with/ });
    };
    await user.click(await screen.findByRole('button', { name: 'Version history for prod' }));
    const changed = within(await compare(1, 2));
    const row = changed.getByTestId('diff-row-env.API_TOKEN');
    expect(row).toHaveTextContent('changed');
    expect(row).toHaveTextContent('•••••• (value 1)');
    expect(row).toHaveTextContent('•••••• (value 2)');
    expect(screen.queryByText(/first-secret|second-secret/)).toBeNull();
    await user.keyboard('{Escape}');
    const equal = within(await compare(1, 3));
    expect(equal.getByText('No differences between the two values.')).toBeInTheDocument();
  });
});

/** A converged profile apply whose fleet rows state the moved env (the fact) beside the
 * recycled rows; the server's verdict is `awaiting`. */
function rolledApply(
  awaiting: { name: string; keys: string[] }[],
): ReturnType<ApiClient['applySettingsProfile']> {
  const moved = { status: 'ok', env_keys: 2, awaiting_respawn: ['BACKEND_MANIFEST_KEY'] };
  return Promise.resolve({
    span_release_error: null,
    roll_deferred: false,
    roll_deferred_to: null,
    hot: [],
    recycle: [
      {
        detail: null,
        name: 'backend-1',
        kind: 'backend',
        status: 'recycled',
        generation_before: 1,
        keys: ['TAI_DEFAULT_REDIS_URL'],
      },
      {
        detail: null,
        name: 'serve-1',
        kind: 'serve',
        status: 'self-deferred',
        generation_before: 2,
        keys: ['TAI_DEFAULT_REDIS_URL'],
      },
    ],
    skipped: [],
    fresh: [{ name: 'backend-1', kind: 'backend', generation: 2 }],
    refused: [] as string[],
    recycle_stopped: null,
    awaiting_respawn: awaiting,
    fanout: {
      mode: 'fleet' as const,
      op: 'reload_config',
      reachable: true,
      local_only: false,
      results: [
        { name: 'serve-1', outcome: 'applied' as const, payload: moved, error: null, detail: null },
        {
          name: 'backend-1',
          outcome: 'applied' as const,
          payload: moved,
          error: null,
          detail: null,
        },
        {
          name: 'backend-2',
          outcome: 'applied' as const,
          payload: moved,
          error: null,
          detail: null,
        },
      ],
      error: null,
    },
  });
}

describe('ProfilesTab — apply report restart panel', () => {
  async function applyWith(awaiting: { name: string; keys: string[] }[]): Promise<HTMLElement> {
    const user = userEvent.setup();
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        diffSettingsProfile: vi.fn(() => Promise.resolve(cleanDiff())),
        applySettingsProfile: vi.fn(() => rolledApply(awaiting)),
      }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Apply profile prod' }));
    const apply = await screen.findByRole('button', { name: 'Apply profile' });
    await waitFor(() => {
      expect(apply).toBeEnabled();
    });
    await user.click(apply);
    return screen.findByTestId('apply-report');
  }

  it('names the report of a landed apply', async () => {
    const report = await applyWith([{ name: 'backend-2', keys: ['BACKEND_MANIFEST_KEY'] }]);
    expect(
      within(report).getByText(
        reportHeading('1 worker needs a restart to apply some settings — apply profile'),
      ),
    ).toBeVisible();
  });

  it('shows no restart panel for a converged roll, whatever the rows state', async () => {
    const report = await applyWith([]);
    expect(within(report).getByTestId('apply-recycle')).toHaveTextContent('recycled');
    expect(within(report).queryByText(/need a restart/)).toBeNull();
  });

  it('lists the workers the server names as still awaiting a respawn', async () => {
    const report = await applyWith([{ name: 'backend-2', keys: ['BACKEND_MANIFEST_KEY'] }]);
    const panel = within(report)
      .getByText(/1 worker needs a restart/)
      .closest('[role="status"]');
    expect(panel).not.toBeNull();
    expect(panel).toHaveTextContent('backend-2');
  });
});

describe('ProfilesTab — a failed apply that carries a recycle roll', () => {
  it('shows the roll beside the error', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        diffSettingsProfile: vi.fn(() => Promise.resolve(cleanDiff())),
        applySettingsProfile: vi.fn(() => Promise.reject(failureWithRoll())),
      }),
      projection: fullProjection(),
    });

    await user.click(await screen.findByRole('button', { name: 'Apply profile prod' }));
    const apply = await screen.findByRole('button', { name: 'Apply profile' });
    await waitFor(() => {
      expect(apply).toBeEnabled();
    });
    await user.click(apply);

    expect(
      await screen.findByText(reportHeading(`${ROLL_FAILURE_HEADING} — apply profile`)),
    ).toBeInTheDocument();
    expect(screen.getByText(ROLL_FAILURE_MESSAGE)).toBeInTheDocument();
  });
});
