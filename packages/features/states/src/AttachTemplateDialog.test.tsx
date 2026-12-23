/** Work a template's form holds and its values do not carry leaves with the template. */
import type { StateDetail } from '@tai42/api-client';
import { screen, within } from '@testing-library/react';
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
const EXTRA = { type: 'object', properties: { extra: { type: 'object', title: 'Extra' } } };

/** Open the dialog over two templates and choose the first. */
async function attachFirst(alpha: Record<string, unknown>, beta: Record<string, unknown>) {
  const user = userEvent.setup({ delay: null });
  renderWithFullAccess(
    <TemplatesTab writeEnds={{ opened: vi.fn(), failed: vi.fn() }} state={STATE} />,
    {
      client: {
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
  return { user, dialog, choose };
}

describe.each([
  ['parameters', (schema: unknown) => ({ parameters: schema })],
  ['declarations', (schema: unknown) => ({ declarations: { schema } })],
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
