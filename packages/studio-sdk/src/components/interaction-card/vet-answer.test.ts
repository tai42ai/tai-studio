import type { FormOption, FormUpdate } from '@tai42/api-client';
import { describe, expect, it, vi } from 'vitest';

import type { JsonSchema } from '../../schema-form/types';
import type { LatestReaction } from './use-latest-reaction';
import { answerVetting } from './vet-answer';

const schema: JsonSchema = {
  type: 'object',
  properties: {
    colour: { type: 'string' },
    size: { type: 'string' },
    note: { type: 'string' },
  },
};

/** One choice of a send's list, with no words of its own. */
function choice(value: string): FormOption {
  return { value, label: null, description: null };
}

const options = {
  colour: [choice('red'), choice('blue')],
  size: [choice('s'), choice('m')],
};
const value = { colour: 'red', size: 's', note: 'first' };

function vettingWith(fireReaction: LatestReaction['fire']) {
  return answerVetting({ schema, options, value, fireReaction });
}

function update(overrides: Partial<FormUpdate>): FormUpdate {
  return { values: {}, options: {}, errors: {}, display: {}, ...overrides };
}

describe('answerVetting', () => {
  it('runs the reaction of the event on the form value', async () => {
    const fire = vi.fn<LatestReaction['fire']>().mockResolvedValue(update({}));
    await vettingWith(fire)({ kind: 'page_advanced', page: 'Details' });
    expect(fire).toHaveBeenCalledExactlyOnceWith({ kind: 'page_advanced', page: 'Details' }, value);
  });

  it('holds the answer when the reaction failed', async () => {
    const vet = vettingWith(() => Promise.resolve(null));
    await expect(vet({ kind: 'submitted' })).resolves.toEqual({ outcome: 'failed' });
  });

  it('hands over the errors when the reaction refused a field', async () => {
    const vet = vettingWith(() => Promise.resolve(update({ errors: { note: 'Too short' } })));
    await expect(vet({ kind: 'submitted' })).resolves.toEqual({
      outcome: 'refused',
      errors: { note: 'Too short' },
    });
  });

  it("folds the update into the answer, and the update's choice lists over the send's", async () => {
    const vet = vettingWith(() =>
      Promise.resolve(
        update({ values: { note: 'second' }, options: { colour: [choice('blue')] } }),
      ),
    );
    await expect(vet({ kind: 'submitted' })).resolves.toEqual({
      outcome: 'passed',
      answer: { size: 's', note: 'second' },
      answerSchema: {
        type: 'object',
        properties: {
          colour: { type: 'string', oneOf: [{ const: 'blue' }] },
          size: { type: 'string', oneOf: [{ const: 's' }, { const: 'm' }] },
          note: { type: 'string' },
        },
      },
    });
  });

  it('rejects with the raise of a reaction that throws', async () => {
    const raised = new Error('reaction broke');
    const vet = vettingWith(() => Promise.reject(raised));
    await expect(vet({ kind: 'submitted' })).rejects.toBe(raised);
  });
});
