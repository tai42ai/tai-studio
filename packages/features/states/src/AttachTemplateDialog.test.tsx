/** Work a template's form holds and its values do not carry leaves with the template. */
import type { StateDetail } from '@tai42/api-client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { TemplatesTab } from './TemplatesTab';
import { clickWhenInteractable, renderWithFullAccess } from './test-utils';

const STATE = {
  name: 'profile',
  description: '',
  schema: { type: 'object' },
  subject_kinds: ['person'],
  default_subject_kind: 'person',
  retention_days: null,
  attachments: [],
  effective_schema: { type: 'object' },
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
  attached_to: 0,
  shipped_default: false,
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

/** Open the dialog over two templates and choose the first. */
async function attachFirst(alpha: Record<string, unknown>, beta: Record<string, unknown>) {
  const user = userEvent.setup({ delay: null });
  const attachStateTemplate = vi.fn().mockResolvedValue({ template: 'alpha', path: [] });
  renderWithFullAccess(
    <TemplatesTab writeEnds={{ opened: vi.fn(), failed: vi.fn(), noted: vi.fn() }} state={STATE} />,
    {
      client: {
        attachStateTemplate,
        listStateTemplates: vi
          .fn()
          .mockResolvedValue([templateDoc('alpha', alpha), templateDoc('beta', beta)]),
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
  await choose('alpha');
  return { user, dialog, choose, attachStateTemplate };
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
  it('shows each parameter with its default, and one without a default as required', async () => {
    const { user, dialog, attachStateTemplate } = await attachFirst(
      {
        parameters: {
          limit: { schema: { type: 'integer' }, default: 5 },
          prefix: { schema: { type: 'string' }, default: '' },
          topic: { schema: { type: 'string' } },
        },
      },
      {},
    );
    expect(dialog.getByRole('spinbutton', { name: 'limit' })).toHaveValue(5);
    expect(dialog.getByRole('textbox', { name: 'prefix' })).toHaveValue('');
    const topic = dialog.getByRole('textbox', { name: 'topic' });
    expect(topic).toBeInvalid();
    expect(dialog.getByRole('textbox', { name: 'prefix' })).toBeValid();
    const attach = dialog.getByRole('button', { name: 'Attach' });
    expect(attach).toBeDisabled();
    await user.type(topic, 'events');
    expect(topic).toBeValid();
    await user.click(attach);
    await waitFor(() => {
      expect(attachStateTemplate).toHaveBeenCalledWith(
        'profile',
        'alpha',
        expect.objectContaining({ parameters: { limit: 5, prefix: '', topic: 'events' } }),
      );
    });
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

  it('can be the root', async () => {
    const { user, dialog, attachStateTemplate } = await attachFirst({}, {});
    await clickWhenInteractable(user, dialog.getByLabelText('Attachment path'));
    await user.click(await screen.findByRole('option', { name: '(root)' }));

    await user.click(dialog.getByRole('button', { name: 'Attach' }));
    await waitFor(() => {
      expect(attachStateTemplate).toHaveBeenCalledExactlyOnceWith(
        'profile',
        'alpha',
        expect.objectContaining({ path: [] }),
      );
    });
  });
});
