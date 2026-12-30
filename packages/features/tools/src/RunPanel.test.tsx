/**
 * Behavioural tests for the run panel. Cover the auto-form path (schema →
 * form → validate → run → typed result), the loud failure surfaces, and the
 * PANEL-VS-AUTOFORM decision driven by the plugin registry:
 *
 *  - auto-form renders from a fetched schema;
 *  - validation blocks Run on a missing required field (no `runTool` call);
 *  - a clean Run renders the typed result viewer;
 *  - a run error surfaces the GENERIC error state;
 *  - a client-timeout expiry surfaces the DISTINCT "still executing" state;
 *  - with no contribution the auto-form renders; after a plugin registers a
 *    panel the contributed panel renders instead;
 *  - neither renders before the plugin load pass is `ready`, and what renders then stays.
 */
import { ApiError, ApiSchemaError, toolRunList, toolRunRecord } from '@tai42/api-client';
import { NavigationProvider, type ToolPanelProps } from '@tai42/studio-sdk';
import { loadPlugin, setPluginHostState } from '@tai42/studio-sdk/host';
import {
  __resetContributions,
  __resetPluginHostState,
  pluginHostStateAt,
} from '@tai42/studio-sdk/testing';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toolSchemaKey } from './keys';
import { RUN_TIMEOUT_MS } from './run';
import { AutoFormRunPanel, RunPanel } from './RunPanel';
import {
  fullProjection,
  renderWithProviders,
  scopedProjection,
  type StubApiClient,
} from './test-utils';

/** No route mounts and no declared route panels: the host inputs of a plugin that contributes none. */
const NO_HOST_INPUTS = { mounts: {}, declaredRoutePanels: [] };

/** Both run doors, as a projection carries them (each a concrete route). */
const RUN_TOOL_ROUTE = { path: '/api/run-tool', methods: ['POST'] };
const TOOL_RUNS_ROUTE = { path: '/api/tool-runs', methods: ['POST'] };

/** Find a button by name and wait until the capability projection has enabled it — the
 * run buttons start disabled (fail-safe) until the projection resolves. */
async function findEnabled(name: string): Promise<HTMLElement> {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => expect(button).toBeEnabled());
  return button;
}

const REQUIRED_NAME_SCHEMA = {
  type: 'object',
  properties: { name: { type: 'string', title: 'Name' } },
  required: ['name'],
} as const;

/** A field of each kind of control a generated form draws. */
const EVERY_CONTROL_SCHEMA = {
  type: 'object',
  properties: {
    city: { type: 'string', title: 'City' },
    mode: { enum: ['first', 'second'], title: 'Mode' },
    loud: { type: 'boolean', title: 'Loud' },
    tags: { type: 'array', items: { type: 'string' }, title: 'Tags' },
  },
} as const;

/** What a form shows only once a control is used: a long choice, a list item, a variant. */
const EVERY_CHOICE_SCHEMA = {
  type: 'object',
  properties: {
    size: { enum: ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'] },
    rows: {
      type: 'array',
      items: { type: 'object', properties: { note: { type: 'string', title: 'Item note' } } },
    },
    shape: {
      anyOf: [
        { type: 'object', title: 'Circle', properties: { r: { type: 'number', title: 'Radius' } } },
        { type: 'object', title: 'Square', properties: { w: { type: 'number', title: 'Width' } } },
      ],
    },
  },
} as const;

/** Every control of the generated form. */
function formControls(): Element[] {
  return [...screen.getByTestId('schema-form').querySelectorAll('input, textarea, select, button')];
}

const EMPTY_OBJECT_SCHEMA = { type: 'object', properties: {}, required: [] } as const;

beforeEach(() => {
  setPluginHostState(pluginHostStateAt('ready'));
});

afterEach(() => {
  __resetContributions();
  __resetPluginHostState();
});

describe('RunPanel — auto-form from a fetched schema', () => {
  it('renders the schema-driven form when the schema loads', async () => {
    const client: StubApiClient = {
      getToolSchema: vi.fn().mockResolvedValue({
        input: REQUIRED_NAME_SCHEMA,
        output: null,
        description: 'Echoes its input.',
      }),
    };
    renderWithProviders(<RunPanel toolName="echo" />, { client });

    expect(await screen.findByTestId('schema-form')).toBeInTheDocument();
    expect(screen.getByText('Echoes its input.')).toBeInTheDocument();
  });

  it('shows a loud error state when the schema request fails', async () => {
    const client: StubApiClient = {
      getToolSchema: vi.fn().mockRejectedValue(new Error('boom: schema failed')),
    };
    renderWithProviders(<RunPanel toolName="echo" />, { client });

    expect(await screen.findByRole('alert')).toHaveTextContent('boom: schema failed');
  });
});

describe('AutoFormRunPanel — validation + run', () => {
  it('blocks Run and never calls runTool when a required field is missing', async () => {
    const user = userEvent.setup();
    const runTool = vi.fn();
    const client: StubApiClient = { runTool, listToolRuns: vi.fn().mockResolvedValue([]) };
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={REQUIRED_NAME_SCHEMA} />, {
      client,
      projection: fullProjection(),
    });

    await user.click(await findEnabled('Run'));

    expect(runTool).not.toHaveBeenCalled();
    expect(screen.getByText('"name" is required')).toBeInTheDocument();
  });

  it('runs with an argument set to No, then without it once it is Not set again', async () => {
    const user = userEvent.setup();
    const runTool = vi.fn().mockResolvedValue({ kind: 'result', result: 'done' });
    const client: StubApiClient = { runTool, listToolRuns: vi.fn().mockResolvedValue([]) };
    const schema = {
      type: 'object',
      properties: { loud: { anyOf: [{ type: 'boolean' }, { type: 'null' }], title: 'Loud' } },
    } as const;
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={schema} />, {
      client,
      projection: fullProjection(),
    });
    const run = await findEnabled('Run');
    const loud = within(screen.getByRole('group', { name: 'Loud' }));
    expect(loud.getByRole('radio', { name: 'Not set' })).toBeChecked();

    await user.click(loud.getByRole('radio', { name: 'No' }));
    await user.click(run);
    expect(runTool).toHaveBeenLastCalledWith(
      { tool: 'echo', kwargs: { loud: false } },
      expect.any(AbortSignal),
    );

    await waitFor(() => expect(run).toBeEnabled());
    await user.click(loud.getByRole('radio', { name: 'Not set' }));
    await user.click(run);
    expect(runTool).toHaveBeenLastCalledWith({ tool: 'echo', kwargs: {} }, expect.any(AbortSignal));
  });

  it('refuses a group cleared of its required field, and runs without the group once it is Not set', async () => {
    const user = userEvent.setup();
    const runTool = vi.fn().mockResolvedValue({ kind: 'result', result: 'done' });
    const client: StubApiClient = { runTool, listToolRuns: vi.fn().mockResolvedValue([]) };
    const box = {
      type: 'object',
      properties: { size: { type: 'integer', title: 'Size' } },
      required: ['size'],
    } as const;
    const schema = {
      type: 'object',
      properties: { box: { anyOf: [box, { type: 'null' }], title: 'Box', default: null } },
    } as const;
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={schema} />, {
      client,
      projection: fullProjection(),
    });
    const run = await findEnabled('Run');
    const group = within(screen.getByRole('group', { name: 'Box' }));
    const size = group.getByRole('spinbutton', { name: 'Size' });

    await user.type(size, '3');
    await user.clear(size);
    await user.click(run);
    expect(runTool).not.toHaveBeenCalled();
    expect(size).toBeInvalid();

    await user.click(group.getByRole('checkbox', { name: 'Not set' }));
    await user.click(run);
    expect(runTool).toHaveBeenCalledWith({ tool: 'echo', kwargs: {} }, expect.any(AbortSignal));
  });

  it('runs the tool and renders an object result in the JSON tree', async () => {
    const user = userEvent.setup();
    const runTool = vi.fn().mockResolvedValue({ kind: 'result', result: { greeting: 'hello' } });
    const client: StubApiClient = { runTool, listToolRuns: vi.fn().mockResolvedValue([]) };
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EMPTY_OBJECT_SCHEMA} />, {
      client,
      projection: fullProjection(),
    });

    await user.click(await findEnabled('Run'));

    expect(await screen.findByText('greeting:')).toBeInTheDocument();
    expect(screen.getByText('"hello"')).toBeInTheDocument();
    expect(runTool).toHaveBeenCalledWith({ tool: 'echo', kwargs: {} }, expect.any(AbortSignal));
  });

  it('surfaces the generic error state when the run fails', async () => {
    const user = userEvent.setup();
    const runTool = vi.fn().mockRejectedValue(new Error('boom: run failed'));
    const client: StubApiClient = { runTool, listToolRuns: vi.fn().mockResolvedValue([]) };
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EMPTY_OBJECT_SCHEMA} />, {
      client,
      projection: fullProjection(),
    });

    await user.click(await findEnabled('Run'));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('boom: run failed');
    // The generic surface — NOT the distinct timeout state.
    expect(screen.queryByTestId('tool-run-timeout')).toBeNull();
  });

  it("renders the outcome a failed terminal delivered beside the door's message", async () => {
    const user = userEvent.setup();
    const runTool = vi.fn().mockRejectedValue(
      new ApiError('tool run failed', 500, undefined, undefined, {
        error: 'tool run failed',
        outcome: { reason: 'the run stopped short' },
      }),
    );
    const client: StubApiClient = { runTool, listToolRuns: vi.fn().mockResolvedValue([]) };
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EMPTY_OBJECT_SCHEMA} />, {
      client,
      projection: fullProjection(),
    });

    await user.click(await findEnabled('Run'));

    expect(await screen.findByRole('alert')).toHaveTextContent('tool run failed');
    const outcome = screen.getByTestId('tool-run-outcome');
    expect(within(outcome).getByRole('heading', { name: 'Outcome' })).toBeInTheDocument();
    expect(within(outcome).getByText('"the run stopped short"')).toBeInTheDocument();
  });

  it('shows the unreadable-answer panel with its details when the run answer fails its schema', async () => {
    const user = userEvent.setup();
    const runTool = vi
      .fn()
      .mockRejectedValue(
        new ApiSchemaError('/api/run-tool', [
          { code: 'invalid_union', path: ['kind'], message: 'Invalid discriminator value' },
        ]),
      );
    const client: StubApiClient = { runTool, listToolRuns: vi.fn().mockResolvedValue([]) };
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EMPTY_OBJECT_SCHEMA} />, {
      client,
      projection: fullProjection(),
    });

    await user.click(await findEnabled('Run'));

    expect(
      await screen.findByText(
        'The run finished, but its answer is in a format this studio cannot read, so it is not shown.',
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByText('Details'));
    expect(screen.getByText('kind: Invalid discriminator value')).toBeVisible();
  });

  it('submits a background run from the secondary action and shows its live detail', async () => {
    const user = userEvent.setup();
    const submitToolRun = vi.fn().mockResolvedValue({ run_id: 'bg1' });
    const getToolRun = vi.fn().mockResolvedValue(
      toolRunRecord.parse({
        run_id: 'bg1',
        tool_name: 'echo',
        status: 'succeeded',
        started_at: 't',
        finished_at: 't2',
        result: { ok: 1 },
      }),
    );
    const client: StubApiClient = {
      runTool: vi.fn(),
      submitToolRun,
      getToolRun,
      listToolRuns: vi.fn().mockResolvedValue([]),
    };
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EMPTY_OBJECT_SCHEMA} />, {
      client,
      projection: fullProjection(),
    });

    await user.click(await findEnabled('Run in background'));

    expect(submitToolRun).toHaveBeenCalledWith({ tool_name: 'echo', arguments: {} });
    const detail = await screen.findByTestId('tool-run-detail');
    expect(within(detail).getByText('ok:')).toBeInTheDocument();
    expect(within(detail).getByText('1')).toBeInTheDocument();
  });

  it('hides the background door and shows the OFF note when the tool-run store is not configured', async () => {
    const user = userEvent.setup();
    const submitToolRun = vi
      .fn()
      .mockRejectedValue(
        new ApiError(
          'background tool runs are not configured: set TAI_TOOL_RUNS_REDIS_URL',
          501,
          'tool-runs-not-configured',
        ),
      );
    const client: StubApiClient = {
      runTool: vi.fn(),
      submitToolRun,
      listToolRuns: vi.fn().mockResolvedValue([]),
    };
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EMPTY_OBJECT_SCHEMA} />, {
      client,
      projection: fullProjection(),
    });

    await user.click(await findEnabled('Run in background'));

    // The 501 is rendered as the muted OFF note (the server's message), never a red error.
    expect(await screen.findByTestId('feature-disabled')).toBeInTheDocument();
    expect(
      screen.getByText('background tool runs are not configured: set TAI_TOOL_RUNS_REDIS_URL'),
    ).toBeInTheDocument();
    // The background door is withdrawn; the sync Run door is unaffected.
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Run in background' })).toBeNull();
    });
    expect(screen.getByRole('button', { name: 'Run' })).toBeInTheDocument();
  });

  it('refetches the recent-runs list after a background submit into an EMPTY list', async () => {
    const user = userEvent.setup();
    const submitToolRun = vi.fn().mockResolvedValue({ run_id: 'bg-new' });
    const getToolRun = vi.fn().mockResolvedValue(
      toolRunRecord.parse({
        run_id: 'bg-new',
        tool_name: 'echo',
        status: 'running',
        started_at: 't',
      }),
    );
    // Empty on first load, then the just-submitted RUNNING run once the submit
    // invalidates and re-fetches the list.
    const listToolRuns = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValue(
        toolRunList.parse([
          { run_id: 'bg-new', tool_name: 'echo', status: 'running', started_at: 't' },
        ]),
      );
    const client: StubApiClient = {
      runTool: vi.fn(),
      submitToolRun,
      getToolRun,
      listToolRuns,
    };
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EMPTY_OBJECT_SCHEMA} />, {
      client,
      projection: fullProjection(),
    });

    // The list starts empty (its poll is stopped: nothing non-terminal to watch).
    expect(await screen.findByText('No background runs yet')).toBeInTheDocument();

    await user.click(await findEnabled('Run in background'));

    // The submit invalidated the list query, so it re-fetched — and the new
    // running run now shows in the recent-runs list.
    await waitFor(() => {
      expect(listToolRuns).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByRole('button', { name: /bg-new/ })).toBeInTheDocument();
  });

  it.each([
    ['invites a caller who may start one', [TOOL_RUNS_ROUTE], 1],
    ['invites no caller who may only run in the foreground', [RUN_TOOL_ROUTE], 0],
    ['invites no caller who may not run the tool', [], 0],
  ])('an empty list of background runs %s', async (_name, routes, invitations) => {
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EMPTY_OBJECT_SCHEMA} />, {
      client: { listToolRuns: vi.fn().mockResolvedValue([]) },
      projection: scopedProjection({ routes }),
    });
    expect(await screen.findByText('No background runs yet')).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.queryAllByText('Run this tool in the background to see its runs here.'),
      ).toHaveLength(invitations);
      expect(screen.queryAllByRole('button', { name: 'Run in background' })).toHaveLength(
        invitations,
      );
    });
  });

  it('lists a background run submitted while the first read of the recent runs is in flight', async () => {
    const user = userEvent.setup();
    const running = { run_id: 'bg-new', tool_name: 'echo', status: 'running', started_at: 't' };
    // The first read reached the server before the submit, so its answer lacks the run.
    let answerFirst = (): void => undefined;
    const listToolRuns = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answerFirst = () => {
              resolve([]);
            };
          }),
      )
      .mockResolvedValue(toolRunList.parse([running]));
    const client: StubApiClient = {
      runTool: vi.fn(),
      submitToolRun: vi.fn().mockResolvedValue({ run_id: 'bg-new' }),
      getToolRun: vi.fn().mockResolvedValue(toolRunRecord.parse(running)),
      listToolRuns,
    };
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EMPTY_OBJECT_SCHEMA} />, {
      client,
      projection: fullProjection(),
    });

    await user.click(await findEnabled('Run in background'));
    await waitFor(() => {
      expect(client.getToolRun).toHaveBeenCalled();
    });
    await act(async () => {
      answerFirst();
      await Promise.resolve();
    });

    expect(await screen.findByRole('button', { name: /bg-new/ })).toBeInTheDocument();
    expect(screen.queryByText('No background runs yet')).toBeNull();
  });

  it('refetches the recent-runs list after a background submit into an ALL-TERMINAL list', async () => {
    const user = userEvent.setup();
    const submitToolRun = vi.fn().mockResolvedValue({ run_id: 'bg-new' });
    const getToolRun = vi.fn().mockResolvedValue(
      toolRunRecord.parse({
        run_id: 'bg-new',
        tool_name: 'echo',
        status: 'running',
        started_at: 't2',
      }),
    );
    // First load: one already-settled run (poll stopped). After the submit the
    // list re-fetches and now also carries the new running run.
    const listToolRuns = vi
      .fn()
      .mockResolvedValueOnce(
        toolRunList.parse([
          { run_id: 'bg-old', tool_name: 'echo', status: 'succeeded', started_at: 't1' },
        ]),
      )
      .mockResolvedValue(
        toolRunList.parse([
          { run_id: 'bg-new', tool_name: 'echo', status: 'running', started_at: 't2' },
          { run_id: 'bg-old', tool_name: 'echo', status: 'succeeded', started_at: 't1' },
        ]),
      );
    const client: StubApiClient = {
      runTool: vi.fn(),
      submitToolRun,
      getToolRun,
      listToolRuns,
    };
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EMPTY_OBJECT_SCHEMA} />, {
      client,
      projection: fullProjection(),
    });

    // The all-terminal list is shown (and its poll is stopped).
    expect(await screen.findByRole('button', { name: /bg-old/ })).toBeInTheDocument();

    await user.click(await findEnabled('Run in background'));

    await waitFor(() => {
      expect(listToolRuns).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByRole('button', { name: /bg-new/ })).toBeInTheDocument();
  });
});

describe('AutoFormRunPanel — client timeout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A run that only ever settles by rejecting when its signal aborts. */
  const neverAnswers = () =>
    vi.fn(
      (_args: unknown, signal?: AbortSignal) =>
        new Promise<never>((_resolve, reject) => {
          signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );

  it('names no background run in the timeout notice once background runs are answered as not configured', async () => {
    const client: StubApiClient = {
      runTool: neverAnswers(),
      submitToolRun: vi
        .fn()
        .mockRejectedValue(
          new ApiError('background tool runs are not configured', 501, 'tool-runs-not-configured'),
        ),
      listToolRuns: vi.fn().mockResolvedValue([]),
    };
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EMPTY_OBJECT_SCHEMA} />, {
      client,
      projection: fullProjection(),
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Run in background' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(screen.queryByRole('button', { name: 'Run in background' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RUN_TIMEOUT_MS + 1);
    });

    const timeout = screen.getByTestId('tool-run-timeout');
    expect(timeout).toHaveTextContent('cannot be retrieved once the client disconnects.');
    expect(timeout).toHaveTextContent('Do not retry');
    expect(timeout).not.toHaveTextContent(/background/i);
  });

  it('shows the distinct "still executing server-side" state on timeout expiry', async () => {
    const runTool = neverAnswers();
    const client: StubApiClient = { runTool, listToolRuns: vi.fn().mockResolvedValue([]) };
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EMPTY_OBJECT_SCHEMA} />, {
      client,
      projection: fullProjection(),
    });

    // Let the capability projection resolve so the run door is enabled before submit.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    // `fireEvent` is synchronous (no userEvent timer coupling under fake timers).
    const runButton = screen.getByRole('button', { name: 'Run' });
    expect(runButton).toBeEnabled();
    const form = runButton.closest('form');
    if (form === null) throw new Error('expected the Run button to be inside a form');
    fireEvent.submit(form);

    // Flush react-query's scheduler tick, then assert the loud running state.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(screen.getByText('Running…', { selector: '[role="status"]' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Running…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(RUN_TIMEOUT_MS);
    });

    const timeout = screen.getByTestId('tool-run-timeout');
    expect(timeout).toHaveTextContent(/still executing on the server/i);
    expect(timeout).toHaveTextContent('use Run in background below');
    // Distinct from the generic failure surface.
    expect(screen.queryByText('Something went wrong')).toBeNull();
    // The panel is the design system's published warn surface, not a local formula:
    // hand-rolled copies drifted to three background recipes and two paddings.
    // (jsdom evaluates no CSS — what is pinned is which surface owns the styling.)
    expect(timeout).toHaveClass('tai-warn-state');
    expect(timeout.getAttribute('style')).toBeNull();
  });
});

describe('AutoFormRunPanel — run-door capability gate', () => {
  function runClient(): StubApiClient {
    return {
      runTool: vi.fn().mockResolvedValue({ kind: 'result', result: { ok: 1 } }),
      submitToolRun: vi.fn().mockResolvedValue({ run_id: 'bg' }),
      listToolRuns: vi.fn().mockResolvedValue([]),
    };
  }

  it('shows both run doors for a full projection', async () => {
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EMPTY_OBJECT_SCHEMA} />, {
      client: runClient(),
      projection: fullProjection(),
    });

    expect(await findEnabled('Run')).toBeInTheDocument();
    expect(await findEnabled('Run in background')).toBeInTheDocument();
    expect(screen.queryByTestId('run-read-only-note')).toBeNull();
  });

  it('shows ONLY the background door to a scoped caller who reaches /api/tool-runs but not /api/run-tool', async () => {
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EMPTY_OBJECT_SCHEMA} />, {
      client: runClient(),
      projection: scopedProjection({ routes: [TOOL_RUNS_ROUTE] }),
    });

    expect(await findEnabled('Run in background')).toBeInTheDocument();
    // The sync Run POSTs the admin-only /api/run-tool — never shown to this caller.
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Run' })).toBeNull();
    });
  });

  it('shows ONLY the sync door to a scoped caller who reaches /api/run-tool but not /api/tool-runs', async () => {
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EMPTY_OBJECT_SCHEMA} />, {
      client: runClient(),
      projection: scopedProjection({ routes: [RUN_TOOL_ROUTE] }),
    });

    expect(await findEnabled('Run')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Run in background' })).toBeNull();
    });
  });

  it('shows a read-only note (no dead buttons) when the caller reaches NEITHER run door', async () => {
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EMPTY_OBJECT_SCHEMA} />, {
      client: runClient(),
      projection: scopedProjection({ routes: [] }),
    });

    const note = await screen.findByTestId('run-read-only-note');
    expect(note).toHaveAttribute('role', 'status');
    expect(note).toHaveTextContent(
      'Running this tool is outside your access — it is shown read-only.',
    );
    expect(screen.queryByRole('button', { name: 'Run' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Run in background' })).toBeNull();
  });

  it('shows a caller who reaches NEITHER run door the whole input schema and no form', async () => {
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EVERY_CHOICE_SCHEMA} />, {
      client: runClient(),
      projection: scopedProjection({ routes: [] }),
    });

    await screen.findByTestId('run-read-only-note');
    const schema = screen.getByRole('group', { name: 'Input schema' });
    for (const text of ['"seventh"', '"Item note"', '"Circle"', '"Square"']) {
      expect(schema).toHaveTextContent(text);
    }
    // A node past the tree's opening depth opens on a click.
    fireEvent.click(within(schema).getByText('r:'));
    expect(schema).toHaveTextContent('"Radius"');
    expect(within(schema).getByRole('button', { name: 'Copy' })).toBeEnabled();
    expect(screen.queryByTestId('schema-form')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Subject/ })).not.toBeInTheDocument();
  });

  it.each([
    ['sync', RUN_TOOL_ROUTE],
    ['background', TOOL_RUNS_ROUTE],
  ])('opens the form and the subject to a caller who reaches the %s door', async (_door, route) => {
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EVERY_CONTROL_SCHEMA} />, {
      client: runClient(),
      projection: scopedProjection({ routes: [route] }),
    });

    await findEnabled(route === RUN_TOOL_ROUTE ? 'Run' : 'Run in background');
    expect(screen.getByLabelText('City')).toBeEnabled();
    for (const control of formControls()) expect(control).toBeEnabled();
    expect(screen.getByRole('button', { name: /Subject/ })).toBeEnabled();
  });

  it('fails safe while the projection is not ready — both doors render disabled', async () => {
    renderWithProviders(<AutoFormRunPanel toolName="echo" schema={EMPTY_OBJECT_SCHEMA} />, {
      client: runClient(),
    });

    expect(await screen.findByRole('button', { name: 'Run' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Run in background' })).toBeDisabled();
    expect(screen.queryByTestId('run-read-only-note')).toBeNull();
  });
});

describe('RunPanel — the open form after its schema is read again', () => {
  const textField = (name: string, value: string) => ({
    [name]: { type: 'string', title: name, default: value },
  });
  const schemaOf = (properties: Record<string, unknown>) => ({
    input: { type: 'object', properties },
    output: null,
    description: null,
  });

  /** Opens a form of `before`, types and runs it, then reads the schema again as `after`. */
  async function runThenReread(before: object, after: object) {
    const user = userEvent.setup();
    const runTool = vi.fn().mockResolvedValue({ kind: 'result', result: 'first answer' });
    const { queryClient } = renderWithProviders(<RunPanel toolName="echo" />, {
      client: {
        getToolSchema: vi.fn().mockResolvedValueOnce(before).mockResolvedValue(after),
        runTool,
        listToolRuns: vi.fn().mockResolvedValue([]),
      },
      projection: fullProjection(),
    });
    const field = await screen.findByLabelText('old');
    await user.clear(field);
    await user.type(field, 'typed');
    await user.click(await findEnabled('Run'));
    expect(await screen.findByText(/first answer/)).toBeInTheDocument();
    await act(() => queryClient.invalidateQueries({ queryKey: toolSchemaKey('echo') }));
    return { user, runTool };
  }

  it('starts again from a changed schema, and keeps the result', async () => {
    const { user, runTool } = await runThenReread(
      schemaOf({ ...textField('old', 'a'), ...textField('kept', 'b') }),
      schemaOf(textField('kept', 'c')),
    );
    await waitFor(() => {
      expect(screen.queryByLabelText('old')).toBeNull();
    });
    expect(screen.getByLabelText('kept')).toHaveValue('c');
    expect(screen.getByText(/first answer/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Run' }));
    expect(runTool).toHaveBeenLastCalledWith(
      expect.objectContaining({ kwargs: { kept: 'c' } }),
      expect.anything(),
    );
  });

  it('keeps what is typed where the schema did not change', async () => {
    const { user, runTool } = await runThenReread(
      schemaOf(textField('old', 'a')),
      schemaOf(textField('old', 'a')),
    );
    expect(screen.getByLabelText('old')).toHaveValue('typed');
    expect(screen.getByText(/first answer/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Run' }));
    expect(runTool).toHaveBeenLastCalledWith(
      expect.objectContaining({ kwargs: { old: 'typed' } }),
      expect.anything(),
    );
  });

  it('drops an error of the older form', async () => {
    const user = userEvent.setup();
    const { queryClient } = renderWithProviders(<RunPanel toolName="echo" />, {
      client: {
        getToolSchema: vi
          .fn()
          .mockResolvedValueOnce({ ...schemaOf({}), input: REQUIRED_NAME_SCHEMA })
          .mockResolvedValue({
            ...schemaOf({}),
            input: { ...REQUIRED_NAME_SCHEMA, title: 'Changed' },
          }),
        listToolRuns: vi.fn().mockResolvedValue([]),
      },
      projection: fullProjection(),
    });
    await user.click(await findEnabled('Run'));
    expect(screen.getByLabelText(/Name/)).toBeInvalid();
    await act(() => queryClient.invalidateQueries({ queryKey: toolSchemaKey('echo') }));
    await waitFor(() => {
      expect(screen.getByLabelText(/Name/)).toBeValid();
    });
  });
});

describe('RunPanel — panel vs auto-form', () => {
  it('falls back to the auto-form when no panel is contributed', async () => {
    const client: StubApiClient = {
      getToolSchema: vi.fn().mockResolvedValue({
        input: EMPTY_OBJECT_SCHEMA,
        output: null,
        description: null,
      }),
    };
    renderWithProviders(<RunPanel toolName="echo" />, { client });

    expect(await screen.findByTestId('schema-form')).toBeInTheDocument();
  });

  it('renders the contributed panel instead of the auto-form', async () => {
    function EchoPanel({ toolName }: ToolPanelProps): ReactNode {
      return <div>Custom panel for {toolName}</div>;
    }
    await loadPlugin(
      'acme',
      (ctx) => {
        ctx.registerToolPanel({ toolName: 'echo', component: EchoPanel });
      },
      NO_HOST_INPUTS,
    );

    const client: StubApiClient = {
      getToolSchema: vi.fn().mockResolvedValue({
        input: EMPTY_OBJECT_SCHEMA,
        output: null,
        description: null,
      }),
    };
    renderWithProviders(<RunPanel toolName="echo" />, { client });

    expect(await screen.findByText('Custom panel for echo')).toBeInTheDocument();
    expect(screen.queryByTestId('schema-form')).toBeNull();
  });

  it("hands a contributed panel its run's answer, with its kind", async () => {
    const answered = vi.fn();
    function EchoPanel({ run }: ToolPanelProps): ReactNode {
      return (
        <button
          onClick={() => {
            void run({ text: 'hi' }).then(answered);
          }}
        >
          Echo
        </button>
      );
    }
    await loadPlugin(
      'acme',
      (ctx) => {
        ctx.registerToolPanel({ toolName: 'echo', component: EchoPanel });
      },
      NO_HOST_INPUTS,
    );
    const answer = { kind: 'result', result: 'hi' };
    renderWithProviders(<RunPanel toolName="echo" />, {
      client: {
        getToolSchema: vi.fn().mockResolvedValue({
          input: EMPTY_OBJECT_SCHEMA,
          output: null,
          description: null,
        }),
        runTool: vi.fn().mockResolvedValue(answer),
      },
    });

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Echo' }));

    await waitFor(() => {
      expect(answered).toHaveBeenCalledWith(answer);
    });
  });

  it('hands a contributed panel the rejection of its run', async () => {
    const caught = vi.fn();
    function EchoPanel({ run }: ToolPanelProps): ReactNode {
      return (
        <button
          onClick={() => {
            run({ text: 'hi' }).catch(caught);
          }}
        >
          Echo
        </button>
      );
    }
    await loadPlugin(
      'acme',
      (ctx) => {
        ctx.registerToolPanel({ toolName: 'echo', component: EchoPanel });
      },
      NO_HOST_INPUTS,
    );
    const refusal = new ApiError('tool is busy', 503);
    const client: StubApiClient = {
      getToolSchema: vi.fn().mockResolvedValue({
        input: EMPTY_OBJECT_SCHEMA,
        output: null,
        description: null,
      }),
      runTool: vi.fn().mockRejectedValue(refusal),
    };
    renderWithProviders(<RunPanel toolName="echo" />, { client });

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Echo' }));

    await waitFor(() => {
      expect(caught).toHaveBeenCalledWith(refusal);
    });
  });
});

describe('RunPanel — the plugin load pass', () => {
  function EchoPanel({ toolName }: ToolPanelProps): ReactNode {
    return <div>Custom panel for {toolName}</div>;
  }

  /** Render `ui`, which shows the tool `echo`, and wait until its schema is read. */
  async function renderWithSchemaRead(ui: ReactNode = <RunPanel toolName="echo" />): Promise<void> {
    const client: StubApiClient = {
      getToolSchema: vi.fn().mockResolvedValue({
        input: EMPTY_OBJECT_SCHEMA,
        output: null,
        description: null,
      }),
    };
    const { queryClient } = renderWithProviders(<>{ui}</>, { client });
    await waitFor(() => {
      expect(queryClient.getQueryState(toolSchemaKey('echo'))?.status).toBe('success');
    });
  }

  it('draws no form while the pass runs, and the panel once it ends', async () => {
    setPluginHostState(pluginHostStateAt('loading'));
    await renderWithSchemaRead();

    expect(screen.queryByTestId('schema-form')).toBeNull();
    expect(screen.queryByText('Custom panel for echo')).toBeNull();

    await act(async () => {
      await loadPlugin(
        'acme',
        (ctx) => {
          ctx.registerToolPanel({ toolName: 'echo', component: EchoPanel });
        },
        NO_HOST_INPUTS,
      );
      setPluginHostState(pluginHostStateAt('ready'));
    });

    expect(screen.getByText('Custom panel for echo')).toBeInTheDocument();
    expect(screen.queryByTestId('schema-form')).toBeNull();
  });

  it('draws the form once the pass ends with no panel for the tool', async () => {
    setPluginHostState(pluginHostStateAt('loading'));
    await renderWithSchemaRead();

    expect(screen.queryByTestId('schema-form')).toBeNull();

    act(() => {
      setPluginHostState(pluginHostStateAt('ready'));
    });

    expect(screen.getByTestId('schema-form')).toBeInTheDocument();
  });

  it('draws no form before a pass is decided', async () => {
    setPluginHostState(pluginHostStateAt('idle'));
    await renderWithSchemaRead();

    expect(screen.queryByTestId('schema-form')).toBeNull();
  });

  it('keeps the panel it drew when the navigation is renewed', async () => {
    await loadPlugin(
      'acme',
      (ctx) => {
        ctx.registerToolPanel({
          toolName: 'echo',
          component: () => <input aria-label="Echo text" />,
        });
      },
      NO_HOST_INPUTS,
    );
    const navigation = {
      navigate: vi.fn(),
      resolvePath: () => '/x',
      navigatePlugin: vi.fn(),
      resolvePluginPath: () => '/x',
    };
    function RenewableNavigation(): ReactNode {
      const [value, setValue] = useState(navigation);
      return (
        <NavigationProvider value={value}>
          <button
            onClick={() => {
              setValue({ ...navigation });
            }}
          >
            Renew
          </button>
          <RunPanel toolName="echo" />
        </NavigationProvider>
      );
    }
    await renderWithSchemaRead(<RenewableNavigation />);
    const user = userEvent.setup();
    const text = await screen.findByRole('textbox', { name: 'Echo text' });
    await user.type(text, 'hello');

    await user.click(screen.getByRole('button', { name: 'Renew' }));

    expect(screen.getByRole('textbox', { name: 'Echo text' })).toBe(text);
    expect(text).toHaveValue('hello');
  });
});
