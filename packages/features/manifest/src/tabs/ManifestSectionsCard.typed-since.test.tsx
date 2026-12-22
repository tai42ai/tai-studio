/** What the add editors' fields hold after a write: the text typed since the press, or nothing. */
import { heldWrite } from '@tai42/test-support';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { fullProjection, renderWithProviders } from '../test-utils';
import { ManifestSectionsCard } from './ManifestSectionsCard';

const applied = {
  status: 'ok',
  env_keys: 0,
  awaiting_respawn: [],
  recycle: null,
  roll_deferred: false,
  roll_deferred_to: null,
  span_release_error: null,
  fanout: { mode: 'local-only', note: 'only this worker reloaded' },
};

const FIELDS = [
  {
    field: 'Add tool entries',
    button: 'Add tool entries',
    door: 'addToolsEntries',
    text: '{"title":"echo"}',
  },
  {
    field: 'Operation name',
    button: 'Add name',
    door: 'updateApiTools',
    text: 'list_agents',
  },
] as const;

async function press({ field, button, door, text }: (typeof FIELDS)[number]) {
  const user = userEvent.setup();
  const write = heldWrite();
  renderWithProviders(<ManifestSectionsCard />, {
    client: { [door]: write.write },
    projection: fullProjection(),
  });
  const input = await screen.findByRole('textbox', { name: field });
  await user.click(input);
  await user.paste(text);
  await user.click(screen.getByRole('button', { name: button }));
  expect(write.write).toHaveBeenCalledOnce();
  return { user, write, input };
}

describe.each(FIELDS)('the field "$field" after its write', (tested) => {
  it('keeps the text typed since the press', async () => {
    const { user, write, input } = await press(tested);
    await user.type(input, 'x');
    await write.land(applied);
    expect(input).toHaveValue(`${tested.text}x`);
  });

  it('is emptied of the text it sent', async () => {
    const { write, input } = await press(tested);
    await write.land(applied);
    expect(input).toHaveValue('');
  });
});

it('empties a name whose only change since the press is a space around it', async () => {
  const { user, write, input } = await press(FIELDS[1]);
  await user.type(input, ' ');
  await write.land(applied);
  expect(input).toHaveValue('');
});
