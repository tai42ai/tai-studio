/**
 * Save-version tests: submit is disabled until a field is dirty; only changed
 * fields are sent (untouched fields omitted → carry-forward); a cleared extensions
 * builder sends an explicit `[]`; an edited-blank description is rejected client
 * side; and a 409 renders verbatim.
 */
import type { PresetDetail } from '@tai42/api-client';
import { toolsListKey } from '@tai42/studio-sdk';
import { pressHeld, refocusWindow } from '@tai42/test-support';
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { presetDetailKey, presetsListKey, presetVersionsKey } from './keys';
import { SaveVersionDialog } from './SaveVersionDialog';
import { fullProjection, renderWithProviders, type StubApiClient } from './test-utils';

const detail = {
  name: 'paris_weather',
  owner: 'alice',
  enabled: true,
  visibility: 'private' as const,
  shared_with: null,
  runs_as: null,
  runs_as_fingerprint: null,
  transferred_at: null,
  transferred_by: null,
  base_tool: 'weather',
  description: 'Paris weather',
  active_version: 2,
  extensions: [['chain']],
  output_schema: null,
  input_schema: null,
  input_map: null,
  output_map: null,
  state_binding: null,
  conversions: [],
  seeded_as: null,
  conflicted: false,
  conflicted_reason: null,
  displaced_from: null,
  uses: [],
  used_by: [],
  fixed_kwargs: { city: 'Paris' },
};

function client(overrides: StubApiClient = {}): StubApiClient {
  return {
    listExtensions: vi
      .fn()
      .mockResolvedValue([{ name: 'chain', kind: 'wrapper', multiple: true, config_schema: null }]),
    listStates: vi.fn().mockResolvedValue([]),
    listStateTemplates: vi.fn().mockResolvedValue([]),
    getToolSchema: vi.fn().mockResolvedValue({
      input: { type: 'object', properties: {}, required: [] },
      output: null,
      description: null,
    }),
    savePresetVersion: vi.fn().mockResolvedValue({
      version: 3,
      body: { ...detail, output_schema: null },
      tags: [],
      created_at: 'now',
      is_current: true,
      notes: [],
    }),
    ...overrides,
  };
}

describe('SaveVersionDialog', () => {
  it('disables submit until at least one field is dirty', () => {
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      {
        client: client(),
      },
    );
    expect(screen.getByRole('button', { name: 'Save as new version' })).toBeDisabled();
  });

  it('states in the Fixed kwargs help that a secret reference stores only the variable name', () => {
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      {
        client: client(),
      },
    );
    const help = screen.getByText(/stores only the environment variable's name/i);
    expect(help).toHaveTextContent('stored in the clear');
  });

  it('carries a !ENV secret reference in an edited fixed_kwargs to the save body verbatim', async () => {
    const user = userEvent.setup({ delay: null });
    const savePresetVersion = vi.fn().mockResolvedValue({
      version: 3,
      body: { ...detail, output_schema: null },
      tags: [],
      created_at: 'now',
      is_current: true,
      notes: [],
    });
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      {
        client: client({ savePresetVersion }),
      },
    );

    // Editing the kwargs to a marker sends it verbatim: the client never resolves it.
    // The raw-JSON view is where a full object is pasted; switch to it, then edit.
    await user.click(screen.getByRole('button', { name: 'JSON' }));
    fireEvent.change(screen.getByLabelText('Fixed kwargs JSON'), {
      target: { value: JSON.stringify({ api_token: '!ENV ${API_TOKEN}' }) },
    });
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    expect(savePresetVersion).toHaveBeenCalledWith('paris_weather', {
      fixed_kwargs: { api_token: '!ENV ${API_TOKEN}' },
    });
  });

  it("keeps the typed draft over a failed re-read, said on the dialog's line", async () => {
    const user = userEvent.setup({ delay: null });
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      {
        client: client({
          listStates: vi.fn().mockResolvedValueOnce([]).mockRejectedValue(new Error('states down')),
        }),
      },
    );
    const description = screen.getByLabelText('Description');
    await user.clear(description);
    await user.type(description, 'Updated');
    refocusWindow();
    expect(
      await screen.findByText('Could not refresh save version — paris_weather: states down'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Description')).toHaveValue('Updated');
    expect(screen.getByRole('button', { name: 'Save as new version' })).toBeEnabled();
  });

  it('reads "Saving version…" on its held submit while the save runs', async () => {
    const user = userEvent.setup({ delay: null });
    const savePresetVersion = vi.fn().mockReturnValue(new Promise(() => undefined));
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      {
        client: client({ savePresetVersion }),
      },
    );

    const description = screen.getByLabelText('Description');
    await user.clear(description);
    await user.type(description, 'Updated');
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    const submit = await screen.findByRole('button', { name: 'Saving version…' });
    expect(submit).toHaveAttribute('aria-disabled', 'true');
    expect(submit).toHaveTextContent(/^Saving version…$/);
  });

  it('sends ONLY the changed description field (untouched fields carry forward)', async () => {
    const user = userEvent.setup({ delay: null });
    const savePresetVersion = vi.fn().mockResolvedValue({
      version: 3,
      body: { ...detail, output_schema: null },
      tags: [],
      created_at: 'now',
      is_current: true,
      notes: [],
    });
    const { queryClient } = renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      { client: client({ savePresetVersion }) },
    );
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const description = screen.getByLabelText('Description');
    await user.clear(description);
    await user.type(description, 'Updated');
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    // Only the edited description is sent; every untouched field carries forward.
    expect(savePresetVersion).toHaveBeenCalledWith('paris_weather', { description: 'Updated' });
    // A successful save invalidates the list, this preset's detail + versions, and
    // the tools master list (the reload rebinds the live tool).
    expect(invalidate).toHaveBeenCalledWith({ queryKey: presetsListKey });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: presetDetailKey('paris_weather') });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: presetVersionsKey('paris_weather') });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: toolsListKey });
  });

  it('sends ONLY the changed field where another version was saved since the dialog opened', async () => {
    const user = userEvent.setup({ delay: null });
    const savePresetVersion = vi.fn().mockResolvedValue({
      version: 4,
      body: detail,
      tags: [],
      created_at: 'now',
      is_current: true,
      notes: [],
    });
    const newer = {
      ...detail,
      active_version: 3,
      description: 'Paris weather, metric',
      fixed_kwargs: { city: 'Paris', units: 'metric' },
      extensions: [],
      input_schema: { type: 'object' },
      input_map: '.city',
      output_schema: { type: 'object' },
      output_map: '.temperature',
      state_binding: {
        states: [
          {
            state: 'counters',
            templates: [],
            subject_expr: null,
            scope_expr: null,
            input_injections: [],
            updates: [],
          },
        ],
      },
    };
    let readAgain = (): void => undefined;
    function Opened() {
      const [read, setRead] = useState<PresetDetail>(detail);
      readAgain = () => {
        setRead(newer);
      };
      return (
        <SaveVersionDialog
          onFailed={vi.fn()}
          onNoted={vi.fn()}
          onOwed={vi.fn()}
          detail={read}
          onClose={vi.fn()}
        />
      );
    }
    renderWithProviders(<Opened />, { client: client({ savePresetVersion }) });

    act(() => {
      readAgain();
    });
    expect(screen.getByRole('button', { name: 'Save as new version' })).toBeDisabled();

    await user.type(screen.getByLabelText('Description'), ' now');
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));
    expect(savePresetVersion).toHaveBeenCalledWith('paris_weather', {
      description: 'Paris weather now',
    });
  });

  it('a field the person never touched is not sent when the preset is read again under the open dialog', async () => {
    const user = userEvent.setup({ delay: null });
    const savePresetVersion = vi.fn().mockResolvedValue({ ...detail, notes: [] });
    function ReadAgain() {
      const [read, setRead] = useState(detail);
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setRead({ ...detail, fixed_kwargs: { city: 'London' } });
            }}
          >
            Read again
          </button>
          <SaveVersionDialog
            onFailed={vi.fn()}
            onNoted={vi.fn()}
            onOwed={vi.fn()}
            detail={read}
            onClose={vi.fn()}
          />
        </>
      );
    }
    renderWithProviders(<ReadAgain />, { client: client({ savePresetVersion }) });
    await user.type(screen.getByLabelText('Description'), ' again');
    // The open dialog holds the rest of the page out of a person's reach.
    fireEvent.click(screen.getByText('Read again'));
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    expect(savePresetVersion).toHaveBeenCalledWith('paris_weather', {
      description: 'Paris weather again',
    });
  });

  it('rejects an edited-blank description client side (inline error, submit blocked)', async () => {
    const user = userEvent.setup({ delay: null });
    const savePresetVersion = vi.fn();
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      {
        client: client({ savePresetVersion }),
      },
    );

    // Clearing the seeded description to blank is a certain 422 (the route rejects an
    // explicit empty description), so the client blocks it with a loud inline error.
    await user.clear(screen.getByLabelText('Description'));
    expect(await screen.findByText('A description is required.')).toBeInTheDocument();

    const submit = screen.getByRole('button', { name: 'Save as new version' });
    expect(submit).toBeDisabled();
    await user.click(submit);
    expect(savePresetVersion).not.toHaveBeenCalled();
  });

  it('sends an explicit [] when the extensions builder is cleared', async () => {
    const user = userEvent.setup({ delay: null });
    const savePresetVersion = vi.fn().mockResolvedValue({
      version: 3,
      body: { ...detail, output_schema: null },
      tags: [],
      created_at: 'now',
      is_current: true,
      notes: [],
    });
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      {
        client: client({ savePresetVersion }),
      },
    );

    // The seeded combo renders with a Remove; clearing it makes extensions dirty.
    await user.click(await screen.findByRole('button', { name: 'Remove extension set chain' }));
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    expect(savePresetVersion).toHaveBeenCalledWith('paris_weather', { extensions: [] });
  });

  it("preserves an untouched combo's author config when a sibling combo is edited", async () => {
    const user = userEvent.setup({ delay: null });
    const savePresetVersion = vi.fn().mockResolvedValue({
      version: 3,
      body: { ...detail, output_schema: null },
      tags: [],
      created_at: 'now',
      is_current: true,
      notes: [],
    });
    // Two combos, the first config-bearing; the name-only builder shows both as names.
    const configDetail = {
      ...detail,
      extensions: [[{ name: 'chain', config: { verifier: 'x' } }], ['batch']],
    };
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={configDetail}
        onClose={vi.fn()}
      />,
      {
        client: client({
          savePresetVersion,
          listExtensions: vi.fn().mockResolvedValue([
            { name: 'chain', kind: 'wrapper', multiple: true, config_schema: null },
            { name: 'batch', kind: 'wrapper', multiple: true, config_schema: null },
          ]),
        }),
      },
    );

    // Remove the SECOND combo; the first (config-bearing) combo is untouched.
    await user.click(await screen.findByRole('button', { name: 'Remove extension set batch' }));
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    // The untouched combo keeps its `{ name, config }` element, not a bare name.
    expect(savePresetVersion).toHaveBeenCalledWith('paris_weather', {
      extensions: [[{ name: 'chain', config: { verifier: 'x' } }]],
    });
  });

  const withSchema = {
    ...detail,
    output_schema: { type: 'object', title: 'Weather', properties: {} },
  };

  it('carry-forward — EXPLICIT set: sends a newly-authored output_schema', async () => {
    const user = userEvent.setup({ delay: null });
    const savePresetVersion = vi.fn().mockResolvedValue({
      version: 3,
      body: { ...detail, output_schema: null },
      tags: [],
      created_at: 'now',
      is_current: true,
      notes: [],
    });
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      {
        client: client({ savePresetVersion }),
      },
    );

    const schema = { type: 'object', title: 'Weather', properties: {} };
    fireEvent.change(screen.getByLabelText('Output schema JSON'), {
      target: { value: JSON.stringify(schema) },
    });
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    expect(savePresetVersion).toHaveBeenCalledWith('paris_weather', { output_schema: schema });
  });

  it('carry-forward — ABSENT: an untouched output_schema is omitted (carries forward)', async () => {
    const user = userEvent.setup({ delay: null });
    const savePresetVersion = vi.fn().mockResolvedValue({
      version: 3,
      body: { ...withSchema },
      tags: [],
      created_at: 'now',
      is_current: true,
      notes: [],
    });
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={withSchema}
        onClose={vi.fn()}
      />,
      {
        client: client({ savePresetVersion }),
      },
    );

    // Change only the description; the seeded output_schema is untouched, so it is NOT sent.
    await user.clear(screen.getByLabelText('Description'));
    await user.type(screen.getByLabelText('Description'), 'Updated');
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    expect(savePresetVersion).toHaveBeenCalledWith('paris_weather', { description: 'Updated' });
    expect(savePresetVersion.mock.lastCall?.[1]).not.toHaveProperty('output_schema');
  });

  it('carry-forward — EXPLICIT clear: clearing the editor sends output_schema: null', async () => {
    const user = userEvent.setup({ delay: null });
    const savePresetVersion = vi.fn().mockResolvedValue({
      version: 3,
      body: { ...detail, output_schema: null },
      tags: [],
      created_at: 'now',
      is_current: true,
      notes: [],
    });
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={withSchema}
        onClose={vi.fn()}
      />,
      {
        client: client({ savePresetVersion }),
      },
    );

    // Clear the seeded schema → an explicit clear, sent as null.
    fireEvent.change(screen.getByLabelText('Output schema JSON'), { target: { value: '' } });
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    expect(savePresetVersion).toHaveBeenCalledWith('paris_weather', { output_schema: null });
  });

  it('renders the field-vs-extension conflict 400 verbatim inline', async () => {
    const user = userEvent.setup({ delay: null });
    const message =
      'output_schema cannot be set both as a field and as an explicit output_schema extension';
    const savePresetVersion = vi.fn().mockRejectedValue(new Error(message));
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      {
        client: client({ savePresetVersion }),
      },
    );

    fireEvent.change(screen.getByLabelText('Output schema JSON'), {
      target: { value: '{"type":"object","title":"X"}' },
    });
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('blocks submit and shows the parser message on malformed fixed_kwargs JSON', async () => {
    const user = userEvent.setup({ delay: null });
    const savePresetVersion = vi.fn();
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      {
        client: client({ savePresetVersion }),
      },
    );

    await user.click(screen.getByRole('button', { name: 'JSON' }));
    const textarea = screen.getByLabelText('Fixed kwargs JSON');
    await user.clear(textarea);
    // Not valid JSON (no braces — `{` is a userEvent key descriptor).
    await user.type(textarea, 'not json');
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    // A malformed body never reaches the server and surfaces a loud field error.
    expect(savePresetVersion).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('renders a 409 conflicted message verbatim', async () => {
    const user = userEvent.setup({ delay: null });
    const savePresetVersion = vi
      .fn()
      .mockRejectedValue(
        new Error("preset 'paris_weather' is conflicted: its name 'paris_weather' is taken"),
      );
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      {
        client: client({ savePresetVersion }),
      },
    );

    await user.clear(screen.getByLabelText('Description'));
    await user.type(screen.getByLabelText('Description'), 'Updated');
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "preset 'paris_weather' is conflicted: its name 'paris_weather' is taken",
    );
  });

  it('validate — sends ONLY the changed fields, as the save does', async () => {
    const user = userEvent.setup({ delay: null });
    const validatePresetVersion = vi.fn().mockResolvedValue({ valid: true, error: null });
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      {
        client: client({ validatePresetVersion }),
      },
    );

    // Validate is enabled even before any edit: every field then carries forward.
    await user.click(await screen.findByRole('button', { name: 'Validate' }));
    expect(validatePresetVersion).toHaveBeenLastCalledWith('paris_weather', {});
    expect(await screen.findByText('Draft binds cleanly')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Description'), ' now');
    await user.click(screen.getByRole('button', { name: 'Validate' }));
    expect(validatePresetVersion).toHaveBeenLastCalledWith('paris_weather', {
      description: 'Paris weather now',
    });
  });

  it('validate — keeps the focus on Validate while the dry run runs, and sends it once', async () => {
    const user = userEvent.setup({ delay: null });
    const validatePresetVersion = vi.fn(() => new Promise<never>(() => undefined));
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      { client: client({ validatePresetVersion }) },
    );
    const validate = await screen.findByRole('button', { name: 'Validate' });
    await user.click(validate);
    await pressHeld(validate);
    expect(validatePresetVersion).toHaveBeenCalledTimes(1);
  });

  it('flags a seeded stale combo (unknown name) with ZERO edits and blocks submit', async () => {
    const user = userEvent.setup({ delay: null });
    // The catalog resolves WITHOUT `chain`, so the seeded `[['chain']]` is stale.
    const savePresetVersion = vi.fn();
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      {
        client: client({
          listExtensions: vi
            .fn()
            .mockResolvedValue([
              { name: 'other', kind: 'wrapper', multiple: true, config_schema: null },
            ]),
          savePresetVersion,
        }),
      },
    );

    // The unknown-name note surfaces with no combo edit at all.
    expect(await screen.findByText('Unknown extension: chain.')).toBeInTheDocument();

    // Make the form dirty; submit still stays blocked while a name is unknown.
    await user.clear(screen.getByLabelText('Description'));
    await user.type(screen.getByLabelText('Description'), 'Updated');
    expect(screen.getByRole('button', { name: 'Save as new version' })).toBeDisabled();
    expect(savePresetVersion).not.toHaveBeenCalled();
  });

  it('stays quiet (no unknown-name note) while the extension catalog is still loading', () => {
    // A never-resolving catalog keeps the builder in its loading state.
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      {
        client: client({
          listExtensions: vi.fn().mockReturnValue(new Promise<never>(() => undefined)),
        }),
      },
    );

    expect(screen.queryByText(/unknown extension/i)).toBeNull();
  });

  it('sends ONLY a newly authored input schema and input map', async () => {
    const user = userEvent.setup({ delay: null });
    const savePresetVersion = vi.fn().mockResolvedValue({
      version: 3,
      body: detail,
      tags: [],
      created_at: 'now',
      is_current: true,
      notes: [],
    });
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      {
        // A seeded session lets the kind table settle, so the map editors draw.
        projection: fullProjection(),
        client: client({ savePresetVersion }),
      },
    );

    const inputSchema = { type: 'object', properties: { town: { type: 'string' } } };
    fireEvent.change(screen.getByLabelText('Input schema JSON'), {
      target: { value: JSON.stringify(inputSchema) },
    });
    await user.type(await screen.findByRole('textbox', { name: 'Input map' }), '.town');
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    expect(savePresetVersion).toHaveBeenCalledWith('paris_weather', {
      input_schema: inputSchema,
      input_map: { content: '.town' },
    });
  });

  it('says how to mark a file and how a map reads its conversion, with no control for conversions', async () => {
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      { projection: fullProjection(), client: client() },
    );

    expect(
      await screen.findByText(
        "An optional jq program that turns the caller's input (.) into the base tool's arguments. $fixed holds the fixed kwargs. $converted holds the converted files: {text: $converted[.document].text} gives the tool, as its argument text, the text of the file given as document.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'An optional JSON Schema for what callers send. An input map needs one. Most tools take a schema only together with an input map. To mark an input as a file, give it "x-tai42-attachment": true, for example {"type": "object", "properties": {"document": {"type": "string", "x-tai42-attachment": true}}}. Clear it to drop the schema; leave it to carry the current one forward.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/conver/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /conver/i })).not.toBeInTheDocument();
  });

  it('leaves the conversions the preset holds out of a saved version', async () => {
    const user = userEvent.setup({ delay: null });
    const savePresetVersion = vi.fn().mockResolvedValue({
      version: 3,
      body: detail,
      tags: [],
      created_at: 'now',
      is_current: true,
      notes: [],
    });
    const converting = {
      ...detail,
      conversions: [{ from_format: 'application/pdf', to_format: 'text/plain' }],
    };
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={converting}
        onClose={vi.fn()}
      />,
      { client: client({ savePresetVersion }) },
    );

    const description = screen.getByRole('textbox', { name: 'Description' });
    await user.clear(description);
    await user.type(description, 'Weather in Paris');
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    expect(savePresetVersion).toHaveBeenCalledWith('paris_weather', {
      description: 'Weather in Paris',
    });
  });

  it('seeds a stored inline output map and sends null when it is cleared', async () => {
    const user = userEvent.setup({ delay: null });
    const savePresetVersion = vi.fn().mockResolvedValue({
      version: 3,
      body: detail,
      tags: [],
      created_at: 'now',
      is_current: true,
      notes: [],
    });
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={{ ...detail, output_map: '.temp' }}
        onClose={vi.fn()}
      />,
      { projection: fullProjection(), client: client({ savePresetVersion }) },
    );

    const editor = await screen.findByRole('textbox', { name: 'Output map' });
    expect(editor).toHaveValue('.temp');
    // The untouched seed is not a change.
    expect(screen.getByRole('button', { name: 'Save as new version' })).toBeDisabled();
    await user.clear(editor);
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));

    expect(savePresetVersion).toHaveBeenCalledWith('paris_weather', { output_map: null });
  });

  it('blocks submit while the input schema is invalid JSON', async () => {
    const user = userEvent.setup({ delay: null });
    const savePresetVersion = vi.fn();
    renderWithProviders(
      <SaveVersionDialog
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onOwed={vi.fn()}
        detail={detail}
        onClose={vi.fn()}
      />,
      {
        client: client({ savePresetVersion }),
      },
    );

    fireEvent.change(screen.getByLabelText('Input schema JSON'), { target: { value: '{ broken' } });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save as new version' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));
    expect(savePresetVersion).not.toHaveBeenCalled();
  });

  describe('state binding', () => {
    const boundAttach = {
      state: 'counters',
      templates: [],
      subject_expr: { content: '.subject' },
      scope_expr: null,
      input_injections: [],
      updates: [],
    };

    const boundDetail = { ...detail, state_binding: { states: [boundAttach] } };

    it("prefills the editor from the record's binding, open on a non-empty one", async () => {
      renderWithProviders(
        <SaveVersionDialog
          onFailed={vi.fn()}
          onNoted={vi.fn()}
          onOwed={vi.fn()}
          detail={boundDetail}
          onClose={vi.fn()}
        />,
        {
          client: client({
            listStates: vi.fn().mockResolvedValue([{ name: 'counters' }]),
          }),
        },
      );

      // The seeded state row is present (its Remove control names the bound state).
      expect(
        await screen.findByRole('button', { name: 'Remove state counters' }),
      ).toBeInTheDocument();
    });

    it('says an outcome update applies only on a conversation turn: a preset run may start outside one', async () => {
      const outcomeUpdate = {
        template_jq: 'settle',
        jq: null,
        adapter: null,
        op_id: null,
        on: 'outcome' as const,
      };
      renderWithProviders(
        <SaveVersionDialog
          onFailed={vi.fn()}
          onNoted={vi.fn()}
          onOwed={vi.fn()}
          detail={{
            ...detail,
            state_binding: { states: [{ ...boundAttach, updates: [outcomeUpdate] }] },
          }}
          onClose={vi.fn()}
        />,
        {
          client: client({ listStates: vi.fn().mockResolvedValue([{ name: 'counters' }]) }),
        },
      );

      expect(await screen.findByRole('combobox', { name: 'Applies' })).toHaveAccessibleDescription(
        "Applies only when this run is part of a conversation turn, or a conversation turn resumes it. Otherwise the run fails and none of this binding's updates apply.",
      );
    });

    it('carries an edited binding into the save-version body', async () => {
      const user = userEvent.setup({ delay: null });
      const savePresetVersion = vi.fn().mockResolvedValue({
        version: 3,
        body: { ...detail, state_binding: null },
        tags: [],
        created_at: 'now',
        is_current: true,
        notes: [],
      });
      renderWithProviders(
        <SaveVersionDialog
          onFailed={vi.fn()}
          onNoted={vi.fn()}
          onOwed={vi.fn()}
          detail={detail}
          onClose={vi.fn()}
        />,
        {
          client: client({
            savePresetVersion,
            listStates: vi.fn().mockResolvedValue([{ name: 'counters' }]),
          }),
        },
      );

      // Seed is empty (no binding); attach a state, then save.
      await user.click(await screen.findByRole('button', { name: 'Bind state (optional)' }));
      await user.click(screen.getByRole('button', { name: 'Attach a state' }));
      await user.click(screen.getByRole('combobox', { name: 'State' }));
      await user.click(await screen.findByRole('option', { name: 'counters' }));
      await user.click(screen.getByRole('button', { name: 'Save as new version' }));

      expect(savePresetVersion).toHaveBeenCalledWith('paris_weather', {
        state_binding: {
          states: [
            {
              state: 'counters',
              templates: [],
              subject_expr: null,
              scope_expr: null,
              input_injections: [],
              updates: [],
            },
          ],
        },
      });
    });

    it('sends an explicit null when the seeded binding is removed', async () => {
      const user = userEvent.setup({ delay: null });
      const savePresetVersion = vi.fn().mockResolvedValue({
        version: 3,
        body: { ...detail, state_binding: null },
        tags: [],
        created_at: 'now',
        is_current: true,
        notes: [],
      });
      renderWithProviders(
        <SaveVersionDialog
          onFailed={vi.fn()}
          onNoted={vi.fn()}
          onOwed={vi.fn()}
          detail={boundDetail}
          onClose={vi.fn()}
        />,
        {
          client: client({
            savePresetVersion,
            listStates: vi.fn().mockResolvedValue([{ name: 'counters' }]),
          }),
        },
      );

      // Remove the seeded state → the editor emits null → the save sends an explicit
      // clear (distinct from an omitted key, which would carry the active binding forward).
      await user.click(await screen.findByRole('button', { name: 'Remove state counters' }));
      await user.click(screen.getByRole('button', { name: 'Save as new version' }));

      expect(savePresetVersion).toHaveBeenCalledWith('paris_weather', { state_binding: null });
    });

    it('validate — sends an explicit null state_binding when the seeded binding is cleared', async () => {
      const user = userEvent.setup({ delay: null });
      const validatePresetVersion = vi.fn().mockResolvedValue({ valid: true, error: null });
      renderWithProviders(
        <SaveVersionDialog
          onFailed={vi.fn()}
          onNoted={vi.fn()}
          onOwed={vi.fn()}
          detail={boundDetail}
          onClose={vi.fn()}
        />,
        {
          client: client({
            validatePresetVersion,
            listStates: vi.fn().mockResolvedValue([{ name: 'counters' }]),
          }),
        },
      );

      // Remove the seeded binding, then validate: the changed binding rides the draft as
      // an explicit clear (an untouched one would be omitted → carried forward).
      await user.click(await screen.findByRole('button', { name: 'Remove state counters' }));
      await user.click(screen.getByRole('button', { name: 'Validate' }));

      expect(validatePresetVersion).toHaveBeenCalledWith('paris_weather', {
        state_binding: null,
      });
    });

    it('validate — renders a state_binding verdict issue verbatim', async () => {
      const user = userEvent.setup({ delay: null });
      const validatePresetVersion = vi.fn().mockResolvedValue({
        valid: false,
        error: 'invalid state_binding: state "counters" is not declared',
      });
      renderWithProviders(
        <SaveVersionDialog
          onFailed={vi.fn()}
          onNoted={vi.fn()}
          onOwed={vi.fn()}
          detail={detail}
          onClose={vi.fn()}
        />,
        {
          client: client({ validatePresetVersion }),
        },
      );

      await user.click(await screen.findByRole('button', { name: 'Validate' }));

      const verdict = await screen.findByText(
        'invalid state_binding: state "counters" is not declared',
      );
      expect(verdict.closest('[role="status"]')).not.toBeNull();
      expect(screen.getByText('Draft is invalid')).toBeInTheDocument();
    });
  });
});
