/**
 * Tests for {@link PolicySection}: what its policy data rows say, what an edit that leaves
 * nothing to send says of the saved value, and its jq-condition field
 * on {@link JqField}, the drop-in control imported straight from @tai42/jq-studio: the inline
 * condition still round-trips its value, the visual-editor door is now ALWAYS present
 * (the editor is a direct dependency, not a plugin-registered extension), and the
 * shape + serverValidate the field is wired with carry an honest JqAuthContext shape
 * and route to the fail-closed `validate-condition` guard, and its Test panel seeds
 * from the LIVE sample-context editor. The shape/validate/sample wiring is asserted
 * directly against the exported {@link CONDITION_SHAPE}, {@link makeConditionServerValidate},
 * and {@link liveSampleInput} — the real objects/providers the field receives.
 */
import { type ApiClient, ApiError } from '@tai42/api-client';
import { KEY_VALUE_HINT } from '@tai42/studio-sdk';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  CONDITION_SHAPE,
  JQ_CONTEXT_HINTS,
  liveSampleInput,
  makeConditionServerValidate,
} from './policy-condition';
import type { PolicySeed } from './policy-data';
import { CONDITION_KEPT, POLICY_DATA_KEPT, PolicySection } from './PolicySection';
import { renderWithProviders } from './test-utils';

function stubClient(methods: Partial<Record<keyof ApiClient, unknown>>): ApiClient {
  return methods as unknown as ApiClient;
}

describe('PolicySection — jq condition field', () => {
  it('round-trips the inline condition value through onChange', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(
      <PolicySection idPrefix="p" onChange={onChange} onConditionTestFailedChange={vi.fn()} />,
      { client: stubClient({}) },
    );

    await user.type(screen.getByRole('textbox', { name: 'Condition' }), '.policy.limit > 0');

    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ condition: { content: '.policy.limit > 0' } }),
      );
    });
  });

  it('offers an always-present visual-editor door on the jq condition field', async () => {
    // JqField is a direct dependency now (no editor-registry door): the visual editor
    // is always available, so the field renders its door unconditionally. The door
    // folds its field label into its accessible name, so it is pinned by the specific
    // "Open the visual editor for jq condition" name — not a bare /visual editor/.
    renderWithProviders(
      <PolicySection idPrefix="p" onChange={vi.fn()} onConditionTestFailedChange={vi.fn()} />,
      { client: stubClient({}) },
    );
    expect(
      await screen.findByRole('button', { name: 'Open the visual editor for Condition' }),
    ).toBeInTheDocument();
  });

  it('declares an honest JqAuthContext shape for the condition field', () => {
    expect(CONDITION_SHAPE.id).toBe('tai42.access-control.jq-auth-context');
    expect(CONDITION_SHAPE.returns).toMatch(/true or false/i);
    // The FULL JqAuthContext key set — a dropped key must fail this test.
    expect(CONDITION_SHAPE.keys.map((k) => k.name)).toEqual([
      'sub',
      'scopes',
      'identity',
      'policy',
      'context',
      'request',
      'system',
    ]);
    // The static skeleton the visual editor's Test panel seeds from.
    expect(CONDITION_SHAPE.sample).toMatchObject({ sub: 'anon', scopes: [] });
  });

  it('offers the self-service declaration of the request to the author, in the hints and the sample', () => {
    expect(JQ_CONTEXT_HINTS).toContain('.request.self_service');
    const request = CONDITION_SHAPE.keys.find((key) => key.name === 'request');
    expect(request?.gloss).toContain('.request.self_service');
    expect(CONDITION_SHAPE.sample).toMatchObject({ request: { self_service: false } });
  });

  it('seeds the visual editor from the LIVE sample-context editor, degrading to the skeleton', () => {
    // The provider JqField.sampleInput receives: a valid editor yields the live
    // parsed object (takes precedence over shape.sample upstream); a blank or
    // malformed editor yields undefined, so JqField falls back to CONDITION_SHAPE.sample.
    expect(liveSampleInput(JSON.stringify({ sub: 'live', scopes: ['admin'] }))).toEqual({
      sub: 'live',
      scopes: ['admin'],
    });
    expect(liveSampleInput('')).toBeUndefined();
    expect(liveSampleInput('   ')).toBeUndefined();
    expect(liveSampleInput('not-json')).toBeUndefined();
    // A non-object (array/scalar) is not a valid sample context → undefined → skeleton.
    expect(liveSampleInput('[1,2,3]')).toBeUndefined();
    expect(liveSampleInput('42')).toBeUndefined();
  });

  it('routes serverValidate to the fail-closed guard and maps its outcomes', async () => {
    const validateCondition = vi.fn();
    const serverValidate = makeConditionServerValidate(
      stubClient({ validateCondition }),
      undefined,
    );

    // A sample object rides as sample_context; result:true → "allows the sample".
    validateCondition.mockResolvedValueOnce({ ok: true, result: true });
    await expect(
      serverValidate({
        expression: '.policy.limit > 0',
        sampleInput: { sub: 'x' },
        sampleVariables: {},
      }),
    ).resolves.toEqual({ ok: true, compiles: true, message: 'allows the sample' });
    expect(validateCondition).toHaveBeenLastCalledWith({
      condition: { content: '.policy.limit > 0' },
      sample_context: { sub: 'x' },
    });

    // result:false → "denies the sample".
    validateCondition.mockResolvedValueOnce({ ok: true, result: false });
    await expect(
      serverValidate({
        expression: '.policy.limit > 0',
        sampleInput: { sub: 'x' },
        sampleVariables: {},
      }),
    ).resolves.toEqual({ ok: true, compiles: true, message: 'denies the sample' });

    // A non-object sample compiles-only — the guard is called WITHOUT a sample.
    validateCondition.mockResolvedValueOnce({ ok: true, result: null });
    await expect(
      serverValidate({ expression: '.x', sampleInput: 'not-an-object', sampleVariables: {} }),
    ).resolves.toEqual({ ok: true, compiles: true, message: undefined });
    expect(validateCondition).toHaveBeenLastCalledWith({ condition: { content: '.x' } });

    // A 400 from the guard maps to a not-ok result carrying its verbatim message.
    validateCondition.mockRejectedValueOnce(new ApiError('bad jq', 400));
    await expect(
      serverValidate({ expression: '.(', sampleInput: { sub: 'x' }, sampleVariables: {} }),
    ).resolves.toEqual({
      ok: false,
      compiles: false,
      message: 'bad jq',
    });
  });
});

describe('PolicySection — policy data', () => {
  it('tells the person of each row it leaves out of the policy data', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(
      <PolicySection
        idPrefix="p"
        seed={{ policy_data: { limit: 5, region: 'north' } }}
        onChange={onChange}
        onConditionTestFailedChange={vi.fn()}
      />,
      { client: stubClient({}) },
    );
    const second = screen.getByLabelText('Policy data key 2');
    await user.clear(second);
    expect(onChange).toHaveBeenLastCalledWith({ policy_data: { limit: 5 } });
    expect(second).toHaveAccessibleDescription(/ Value 2 has no name, so it is not used/);
    await user.type(second, 'limit');
    expect(onChange).toHaveBeenLastCalledWith({ policy_data: { limit: 'north' } });
    expect(screen.getByLabelText('Policy data key 1')).toHaveAccessibleDescription(
      / Value 1 is not used: a later one is also named "limit"/,
    );
  });

  it('says in its hint that quotes keep a value as text, and sends each as it says', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(
      <PolicySection idPrefix="p" onChange={onChange} onConditionTestFailedChange={vi.fn()} />,
      { client: stubClient({}) },
    );
    await user.click(screen.getByRole('button', { name: 'Add Policy data row' }));
    await user.type(screen.getByLabelText('Policy data key 1'), 'level');
    const value = screen.getByLabelText('Policy data value 1');
    expect(value).toHaveAccessibleDescription(
      `Optional. Values the condition can read as .policy.<key>. ${KEY_VALUE_HINT}`,
    );
    for (const [typed, sent] of [
      ['8', 8],
      ['true', true],
      ['[1, 2]', [1, 2]],
      ['"8"', '8'],
      ['"true"', 'true'],
      [String.raw`"a \"b\" \\ c\nd"`, 'a "b" \\ c\nd'],
    ] as const) {
      await user.clear(value);
      await user.click(value);
      await user.paste(typed);
      expect(onChange).toHaveBeenLastCalledWith({ policy_data: { level: sent } });
    }
  });
});

describe('PolicySection — a saved value an edit leaves nothing to send for', () => {
  function renderSection(seed?: PolicySeed): ReturnType<typeof vi.fn> {
    const onChange = vi.fn();
    renderWithProviders(
      <PolicySection
        idPrefix="p"
        seed={seed}
        onChange={onChange}
        onConditionTestFailedChange={vi.fn()}
      />,
      { client: stubClient({ listTemplates: () => Promise.resolve(['ac_tier']) }) },
    );
    return onChange;
  }

  it('says once that the saved policy data is kept, for an unnamed and for a removed last row', async () => {
    const user = userEvent.setup();
    const onChange = renderSection({ policy_data: { limit: 5 } });
    expect(screen.queryByText(POLICY_DATA_KEPT)).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText('Policy data key 1'));
    expect(onChange).toHaveBeenLastCalledWith({});
    expect(screen.getByText(POLICY_DATA_KEPT)).toHaveRole('status');
    expect(screen.getByRole('alert')).toHaveTextContent(/^Value 1 has no name/);

    await user.click(screen.getByRole('button', { name: 'Remove Policy data row 1' }));
    expect(screen.getByText(POLICY_DATA_KEPT)).toHaveRole('status');

    await user.click(screen.getByRole('button', { name: 'Clear policy data' }));
    await user.click(screen.getByRole('button', { name: 'Yes, clear policy data' }));
    expect(onChange).toHaveBeenLastCalledWith({ policy_data: null });
    expect(screen.queryByText(POLICY_DATA_KEPT)).not.toBeInTheDocument();
  });

  it('says once that the saved condition is kept, for an emptied text and for an unpicked template', async () => {
    const user = userEvent.setup();
    const onChange = renderSection({ condition: { content: '.a', kwargs: { min: 1 } } });
    expect(screen.queryByText(CONDITION_KEPT)).not.toBeInTheDocument();

    await user.clear(screen.getByRole('textbox', { name: 'Condition' }));
    expect(onChange).toHaveBeenLastCalledWith({});
    expect(screen.getByText(CONDITION_KEPT)).toHaveRole('status');

    await user.type(screen.getByRole('textbox', { name: 'Condition' }), '.b');
    expect(screen.queryByText(CONDITION_KEPT)).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Stored template' }));
    expect(onChange).toHaveBeenLastCalledWith({});
    expect(screen.getByText(CONDITION_KEPT)).toHaveRole('status');

    await user.click(screen.getByRole('button', { name: 'Remove condition' }));
    await user.click(screen.getByRole('button', { name: 'Yes, remove condition' }));
    expect(onChange).toHaveBeenLastCalledWith({ condition: null });
    expect(screen.queryByText(CONDITION_KEPT)).not.toBeInTheDocument();
  });

  it('says nothing of a saved value where the key holds none', async () => {
    const user = userEvent.setup();
    renderSection();
    await user.click(screen.getByRole('button', { name: 'Add Policy data row' }));
    await user.click(screen.getByRole('button', { name: 'Remove Policy data row 1' }));
    const condition = screen.getByRole('textbox', { name: 'Condition' });
    await user.type(condition, '.a');
    await user.clear(condition);
    expect(screen.queryByText(POLICY_DATA_KEPT)).not.toBeInTheDocument();
    expect(screen.queryByText(CONDITION_KEPT)).not.toBeInTheDocument();
  });
});
