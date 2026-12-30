/**
 * The attach dialog: a template's parameters with the tick that leaves one to its default, the
 * two places, the form's own check, and the platform's answer to the body as the form holds it.
 */
import { ApiError, type StateDetail } from '@tai42/api-client';
import { refocusWindow } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { narrows, NARROWS_MESSAGE } from './migration-refusals-fixtures';
import { TemplatesTab } from './TemplatesTab';
import {
  clickWhenInteractable,
  renderWithFullAccess,
  type StubApiClient,
  unsharedOwnership,
} from './test-utils';

const STATE = {
  ...unsharedOwnership,
  name: 'profile',
  description: '',
  schema: { type: 'object' },
  subject_kinds: ['person'],
  default_subject_kind: 'person',
  retention_days: null,
  attachments: [],
  effective_schema: {
    type: 'object',
    properties: { notes: { type: 'object', properties: { inner: { type: 'object' } } } },
  },
  regimes: [],
} as unknown as StateDetail;

const templateDoc = (name: string, over: Record<string, unknown>) => ({
  kind: 'state-template',
  name,
  description: 'A fragment',
  parameters: {},
  schema: { type: 'object' },
  regimes: [],
  declarations: null,
  trace: {},
  attached_to_own: 0,
  attached_to_others: 0,
  delete_refusal: null,
  shipped_default: false,
  ...unsharedOwnership,
  ...over,
});

const labelsOf = (type: string) => ({
  type: 'object',
  required: ['labels'],
  properties: { labels: { type: 'object', title: 'Labels', additionalProperties: { type } } },
});
/** An object schema's properties as a template declares them: a map of parameters. */
const parametersOf = (schema: { readonly properties: Record<string, unknown> }) =>
  Object.fromEntries(
    Object.entries(schema.properties).map(([name, property]) => [name, { schema: property }]),
  );
const EXTRA = { type: 'object', properties: { extra: { type: 'object', title: 'Extra' } } };

const USE_DEFAULT = "Use the template's default";
const ADMITTED = { state: 'profile', template: 'alpha', admitted: true };

/** Open the dialog over two templates and choose the first. */
async function attachFirst(
  alpha: Record<string, unknown>,
  beta: Record<string, unknown>,
  over: StubApiClient = {},
) {
  const user = userEvent.setup({ delay: null });
  const attachStateTemplate = vi.fn().mockResolvedValue({ template: 'alpha', path: [] });
  const checkStateAttach = vi.fn().mockResolvedValue(ADMITTED);
  renderWithFullAccess(
    <TemplatesTab writeEnds={{ opened: vi.fn(), failed: vi.fn(), noted: vi.fn() }} state={STATE} />,
    {
      client: {
        attachStateTemplate,
        checkStateAttach,
        listStateAttachments: vi.fn().mockResolvedValue([]),
        listStateTemplates: vi
          .fn()
          .mockResolvedValue([templateDoc('alpha', alpha), templateDoc('beta', beta)]),
        ...over,
      },
    },
  );
  const [attach] = await screen.findAllByRole('button', { name: 'Attach template' });
  if (attach === undefined) throw new Error('no Attach template button');
  await user.click(attach);
  const dialog = within(await screen.findByRole('dialog'));
  const choose = async (name: string) => {
    await clickWhenInteractable(user, dialog.getByLabelText('Template'));
    await user.click(await screen.findByRole('option', { name: `${name} — A fragment` }));
  };
  const place = async (name: string) => {
    await clickWhenInteractable(user, dialog.getByLabelText('Attachment path'));
    await user.click(await screen.findByRole('option', { name }));
  };
  const attachButton = () => dialog.getByRole('button', { name: 'Attach' });
  await choose('alpha');
  return { user, dialog, choose, place, attachButton, attachStateTemplate, checkStateAttach };
}

describe.each([
  [
    'parameters',
    (schema: Parameters<typeof parametersOf>[0]) => ({ parameters: parametersOf(schema) }),
  ],
  ['declarations', (schema: Parameters<typeof parametersOf>[0]) => ({ declarations: { schema } })],
])('AttachTemplateDialog — another template chosen, %s', (_part, holding) => {
  it('drops an entry not named yet', async () => {
    const { user, dialog, choose } = await attachFirst(
      holding(labelsOf('string')),
      holding(labelsOf('number')),
    );
    await user.click(dialog.getByRole('button', { name: 'Add entry' }));
    expect(dialog.getByRole('textbox', { name: 'Key 1' })).toBeInTheDocument();
    await choose('beta');
    expect(dialog.getByText('No entries')).toBeInTheDocument();
  });

  it('drops half-typed JSON', async () => {
    const { user, dialog, choose } = await attachFirst(holding(EXTRA), holding(EXTRA));
    await user.click(dialog.getByRole('textbox', { name: 'Extra JSON' }));
    await user.paste('{"a"');
    await choose('beta');
    expect(dialog.getByRole('textbox', { name: 'Extra JSON' })).toHaveValue('');
  });
});

describe('AttachTemplateDialog — the parameters of a template', () => {
  const PARAMETERS = {
    parameters: {
      limit: { schema: { type: 'integer' }, default: 5 },
      topic: { schema: { type: 'string' } },
      prefix: { schema: { type: 'string' }, default: '' },
      loud: { schema: { type: 'boolean' }, default: true },
    },
  };

  it('leaves a parameter to its default until its tick is cleared, and stores only the given', async () => {
    const { user, dialog, attachButton, attachStateTemplate } = await attachFirst(PARAMETERS, {});
    const row = (name: string) => within(dialog.getByRole('group', { name }));
    expect(dialog.getAllByRole('checkbox', { name: USE_DEFAULT })).toHaveLength(3);
    expect(row('limit').getByRole('checkbox', { name: USE_DEFAULT })).toBeChecked();
    expect(row('limit').getByText('5')).toBeInTheDocument();
    expect(row('prefix').getByText('—')).toBeInTheDocument();
    expect(row('loud').getByText('Yes')).toBeInTheDocument();
    expect(dialog.queryByRole('spinbutton')).toBeNull();
    expect(
      dialog.getByText(
        "A parameter left to the template's default is not stored: the default applies, also when the template changes it.",
      ),
    ).toBeInTheDocument();

    const topic = dialog.getByRole('textbox', { name: 'topic' });
    expect(topic).toBeInvalid();
    expect(attachButton()).toBeDisabled();
    await user.type(topic, 'events');
    expect(topic).toBeValid();

    await user.click(row('limit').getByRole('checkbox', { name: USE_DEFAULT }));
    expect(row('limit').getByRole('spinbutton', { name: 'limit' })).toHaveValue(5);
    await user.click(attachButton());
    await waitFor(() => {
      expect(attachStateTemplate).toHaveBeenCalledWith('profile', 'alpha', {
        path: ['alpha'],
        parameters: { topic: 'events', limit: 5 },
        declarations: {},
      });
    });
  });

  it("draws the parameters in the template's order", async () => {
    const { user, dialog } = await attachFirst(PARAMETERS, {});
    for (const tick of dialog.getAllByRole('checkbox', { name: USE_DEFAULT })) {
      await user.click(tick);
    }
    const labels = Object.keys(PARAMETERS.parameters).map((name) =>
      dialog.getByLabelText(name, { selector: 'input, button' }),
    );
    for (const [i, label] of labels.slice(1).entries()) {
      expect(labels[i]?.compareDocumentPosition(label)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
  });

  it('opens a parameter on the default again once its tick was set, and does not send it ticked', async () => {
    const { user, dialog, checkStateAttach } = await attachFirst(
      { parameters: { limit: { schema: { type: 'integer' }, default: 5 } } },
      {},
    );
    const tick = dialog.getByRole('checkbox', { name: USE_DEFAULT });
    await user.click(tick);
    const field = dialog.getByRole('spinbutton', { name: 'limit' });
    await user.clear(field);
    expect(field).toBeInvalid();
    await user.type(field, '8');
    await waitFor(() => {
      expect(checkStateAttach.mock.lastCall?.[2]).toMatchObject({ parameters: { limit: 8 } });
    });
    await user.click(tick);
    await waitFor(() => {
      expect(checkStateAttach.mock.lastCall?.[2]).toMatchObject({ parameters: {} });
    });
    expect((checkStateAttach.mock.lastCall?.[2] as { parameters: object }).parameters).toEqual({});
    await user.click(tick);
    expect(dialog.getByRole('spinbutton', { name: 'limit' })).toHaveValue(5);
  });

  it('sends an emptied text as the empty string, and flags one its schema does not admit', async () => {
    const { user, dialog, attachButton, checkStateAttach } = await attachFirst(
      {
        parameters: {
          free: { schema: { type: 'string' }, default: 'a' },
          held: { schema: { type: 'string', minLength: 1 }, default: 'b' },
        },
      },
      {},
    );
    for (const tick of dialog.getAllByRole('checkbox', { name: USE_DEFAULT })) {
      await user.click(tick);
    }
    await user.clear(dialog.getByRole('textbox', { name: 'free' }));
    await waitFor(() => {
      expect(checkStateAttach.mock.lastCall?.[2]).toMatchObject({
        parameters: { free: '', held: 'b' },
      });
    });
    expect(attachButton()).toBeEnabled();
    await user.clear(dialog.getByRole('textbox', { name: 'held' }));
    expect(dialog.getByRole('textbox', { name: 'held' })).toBeInvalid();
    expect(attachButton()).toBeDisabled();
  });

  it('reads a reference inside a parameter against that parameter', async () => {
    const { dialog } = await attachFirst(
      {
        parameters: {
          'a/b': {
            schema: {
              $ref: '#/$defs/Pair',
              $defs: {
                Pair: { type: 'object', properties: { default: { $ref: '#/$defs/Word' } } },
                Word: { type: 'string', title: 'Word' },
              },
            },
          },
        },
      },
      {},
    );
    expect(dialog.getByRole('textbox', { name: 'Word' })).toBeInTheDocument();
  });

  it.each([
    [
      'refers to a named anchor',
      { $ref: '#Word', $defs: { Text: { $anchor: 'Word', type: 'string', title: 'Word' } } },
    ],
    [
      'holds an unused reference that does not decode',
      { type: 'string', title: 'Word', $defs: { Unused: { $ref: '#/$defs/caf%E9' } } },
    ],
  ])('attaches a template whose parameter %s', async (_what, schema) => {
    const { user, dialog, attachStateTemplate } = await attachFirst(
      { parameters: { topic: { schema } } },
      {},
    );
    await user.type(dialog.getByRole('textbox', { name: 'Word' }), 'events');
    await user.click(dialog.getByRole('button', { name: 'Attach' }));
    await waitFor(() => {
      expect(attachStateTemplate).toHaveBeenCalledWith(
        'profile',
        'alpha',
        expect.objectContaining({ parameters: { topic: 'events' } }),
      );
    });
  });
});

describe('the path a template is attached at', () => {
  it("starts at the chosen template's name", async () => {
    const { user, dialog, choose, attachStateTemplate } = await attachFirst({}, {});
    expect(dialog.getByLabelText('Attachment path')).toHaveTextContent('alpha');

    await choose('beta');
    expect(dialog.getByLabelText('Attachment path')).toHaveTextContent('beta');

    await user.click(dialog.getByRole('button', { name: 'Attach' }));
    await waitFor(() => {
      expect(attachStateTemplate).toHaveBeenCalledExactlyOnceWith(
        'profile',
        'beta',
        expect.objectContaining({ path: ['beta'] }),
      );
    });
  });

  it("is the root or the template's own name, whatever objects the state's schema holds", async () => {
    const { user, dialog } = await attachFirst({}, {});
    await clickWhenInteractable(user, dialog.getByLabelText('Attachment path'));
    const options = await screen.findAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['(root)', 'alpha']);
  });

  it('can be the root, held through every edit', async () => {
    const { user, dialog, place, attachButton, attachStateTemplate } = await attachFirst(
      { declarations: { schema: labelsOf('string') } },
      {},
    );
    await place('(root)');
    const path = dialog.getByLabelText('Attachment path');
    await user.click(dialog.getByRole('button', { name: 'Add entry' }));
    await user.type(dialog.getByRole('textbox', { name: 'Key 1' }), 'k');
    await user.tab();
    expect(path).toHaveTextContent('(root)');
    const value = within(dialog.getByRole('group', { name: 'Declarations' }))
      .getAllByRole('textbox')
      .at(-1);
    if (value === undefined) throw new Error('no value field');
    await user.type(value, 'v');
    await user.clear(value);
    expect(path).toHaveTextContent('(root)');
    await user.type(value, 'w');
    expect(path).toHaveTextContent('(root)');

    await user.click(attachButton());
    await waitFor(() => {
      expect(attachStateTemplate).toHaveBeenCalledExactlyOnceWith(
        'profile',
        'alpha',
        expect.objectContaining({ path: [], declarations: { labels: { k: 'w' } } }),
      );
    });
  });
});

describe("the platform's answer to the attach the form holds", () => {
  const COLLISION = "attach of template 'alpha' at [] collides with existing property 'notes'";
  const refusedAtRoot = () =>
    vi
      .fn()
      .mockImplementation((_state: string, _template: string, body: { path: string[] }) =>
        body.path.length === 0
          ? Promise.reject(new ApiError(COLLISION, 422))
          : Promise.resolve(ADMITTED),
      );
  const tagged = {
    declarations: {
      schema: {
        type: 'object',
        required: ['tag'],
        properties: { tag: { type: 'string', title: 'Tag', minLength: 1 } },
      },
    },
  };

  it('admitted: nothing is drawn, and Attach is on', async () => {
    const { dialog, attachButton, checkStateAttach } = await attachFirst({}, {});
    await waitFor(() => {
      expect(checkStateAttach).toHaveBeenCalledExactlyOnceWith(
        'profile',
        'alpha',
        { path: ['alpha'], parameters: {}, declarations: {} },
        expect.any(AbortSignal),
      );
    });
    expect(dialog.queryByRole('alert')).toBeNull();
    expect(attachButton()).toBeEnabled();
  });

  it('refused: its words are drawn with Attach off, and leave with the place they answered', async () => {
    const { dialog, place, attachButton } = await attachFirst(
      {},
      {},
      { checkStateAttach: refusedAtRoot() },
    );
    await place('(root)');
    expect(await dialog.findByText(COLLISION)).toBeInTheDocument();
    expect(attachButton()).toBeDisabled();
    expect(dialog.getByLabelText('Attachment path')).toHaveTextContent('(root)');
    expect(dialog.queryByRole('button', { name: 'Retry' })).toBeNull();
    await place('alpha');
    expect(dialog.queryByText(COLLISION)).toBeNull();
    expect(attachButton()).toBeEnabled();
  });

  it('refused over the stored records alone: Attach is on, and its refusal opens the migration', async () => {
    const attachStateTemplate = vi.fn().mockRejectedValue(narrows());
    const checkStateAttach = vi.fn().mockRejectedValue(narrows());
    const { user, dialog, attachButton } = await attachFirst(
      {},
      {},
      { checkStateAttach, attachStateTemplate },
    );
    await waitFor(() => {
      expect(checkStateAttach).toHaveBeenCalledOnce();
    });
    expect(dialog.queryByText(NARROWS_MESSAGE)).toBeNull();
    expect(attachButton()).toBeEnabled();
    await user.click(attachButton());
    expect(await dialog.findByText(NARROWS_MESSAGE)).toBeInTheDocument();
    expect(dialog.getByTestId('migration-program')).toHaveAttribute('open');
  });

  it('is not asked for while a declaration is flagged where it stands', async () => {
    const { user, dialog, attachButton, checkStateAttach } = await attachFirst(tagged, {});
    const tag = dialog.getByRole('textbox', { name: 'Tag' });
    expect(tag).toBeInvalid();
    expect(attachButton()).toBeDisabled();
    expect(checkStateAttach).not.toHaveBeenCalled();
    await user.type(tag, 'x');
    await waitFor(() => {
      expect(checkStateAttach).toHaveBeenCalledOnce();
    });
    expect(checkStateAttach.mock.lastCall?.[2]).toMatchObject({ declarations: { tag: 'x' } });
    expect(attachButton()).toBeEnabled();
    await user.clear(tag);
    expect(tag).toBeInvalid();
    expect(attachButton()).toBeDisabled();
    expect(checkStateAttach).toHaveBeenCalledOnce();
  });

  it('is drawn under no other template or place while a field is flagged', async () => {
    const { dialog, choose, place, attachButton } = await attachFirst({}, tagged, {
      checkStateAttach: refusedAtRoot(),
    });
    await place('(root)');
    expect(await dialog.findByText(COLLISION)).toBeInTheDocument();
    await choose('beta');
    expect(dialog.queryByText(COLLISION)).toBeNull();
    await place('(root)');
    expect(dialog.queryByText(COLLISION)).toBeNull();
    expect(attachButton()).toBeDisabled();
  });

  it('leaves while a field holds text its value does not carry', async () => {
    const { user, dialog, attachButton } = await attachFirst(
      { declarations: { schema: EXTRA } },
      {},
      { checkStateAttach: refusedAtRoot() },
    );
    const extra = dialog.getByRole('textbox', { name: 'Extra JSON' });
    await clickWhenInteractable(user, dialog.getByLabelText('Attachment path'));
    await user.click(await screen.findByRole('option', { name: '(root)' }));
    expect(await dialog.findByText(COLLISION)).toBeInTheDocument();
    await user.click(extra);
    await user.paste('{"a"');
    expect(dialog.queryByText(COLLISION)).toBeNull();
    expect(attachButton()).toBeDisabled();
  });

  it('is asked once per change, and a late answer to an older body is not drawn', async () => {
    const answers: ((error: unknown) => void)[] = [];
    const checkStateAttach = vi.fn().mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          answers.push(reject);
        }),
    );
    const { dialog, place, attachButton } = await attachFirst({}, {}, { checkStateAttach });
    await place('(root)');
    await waitFor(() => {
      expect(checkStateAttach).toHaveBeenCalledTimes(2);
    });
    answers[0]?.(new ApiError('of the older place', 422));
    answers[1]?.(new ApiError(COLLISION, 422));
    expect(await dialog.findByText(COLLISION)).toBeInTheDocument();
    expect(dialog.queryByText('of the older place')).toBeNull();
    expect(attachButton()).toBeDisabled();
    refocusWindow();
    await place('alpha');
    await waitFor(() => {
      expect(checkStateAttach).toHaveBeenCalledTimes(3);
    });
  });

  it('that failed to come is said with Retry, and leaves Attach on', async () => {
    const checkStateAttach = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('state store is down', 503))
      .mockResolvedValue(ADMITTED);
    const { user, dialog, attachButton } = await attachFirst({}, {}, { checkStateAttach });
    expect(await dialog.findByText('state store is down')).toBeInTheDocument();
    expect(attachButton()).toBeEnabled();
    await user.click(dialog.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(dialog.queryByText('state store is down')).toBeNull();
    });
    expect(checkStateAttach).toHaveBeenCalledTimes(2);
  });
});

it('stands its fields in the order they are decided', async () => {
  const { dialog } = await attachFirst(
    {
      parameters: { topic: { schema: { type: 'string' } } },
      declarations: { schema: EXTRA },
    },
    {},
  );
  const fields = [
    dialog.getByLabelText('Template'),
    dialog.getByRole('group', { name: 'Parameters' }),
    dialog.getByRole('group', { name: 'Declarations' }),
    dialog.getByLabelText('Attachment path'),
    dialog.getByTestId('migration-program'),
  ];
  for (const [i, field] of fields.slice(1).entries()) {
    expect(fields[i]?.compareDocumentPosition(field)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  }
});
