import type { ApiClient } from '@tai42/api-client';
import { FormReadyHost } from '@tai42/studio-sdk/testing';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { SettingsFieldModel } from './settings-field';
import { SettingsField } from './SettingsField';
import { renderWithProviders } from './test-utils';

const NOTE = 'Each model call may set its own.';

function fieldOf(over: Partial<SettingsFieldModel>): SettingsFieldModel {
  return {
    name: 'limit',
    env_var: 'TAI_LIMIT',
    accepted_env_vars: ['TAI_LIMIT'],
    key_material: false,
    names_stored_refs: false,
    reload_class: 'hot',
    type: 'string',
    default: null,
    required: false,
    secret: false,
    description: 'The limit',
    nested_group: null,
    default_namespace_var: null,
    own_of: 'model call',
    value: null,
    value_source: 'field_default',
    ...over,
  };
}

function renderField(over: Partial<SettingsFieldModel>, readOnly = false): void {
  renderWithProviders(
    <FormReadyHost>
      <SettingsField field={fieldOf(over)} pending={{}} readOnly={readOnly} onChange={vi.fn()} />
    </FormReadyHost>,
    { client: {} as ApiClient },
  );
}

const KINDS: [string, Partial<SettingsFieldModel>][] = [
  ['text', {}],
  ['number', { type: 'integer', value: 3, value_source: 'stored' }],
  ['secret', { secret: true, value: 'hidden', value_source: 'stored' }],
  ['checkbox', { type: 'boolean', value: true, value_source: 'stored' }],
];

describe('SettingsField', () => {
  it.each(KINDS)('says on a %s field which thing may set its own', (_kind, over) => {
    renderField(over);

    expect(screen.getByText(NOTE)).toBeVisible();
    expect(screen.getByText('The limit')).toBeVisible();
    expect(screen.getByLabelText('limit')).toHaveAccessibleDescription(
      expect.stringContaining(NOTE),
    );
  });

  it.each(KINDS)('says it on a %s field without a description', (_kind, over) => {
    renderField({ ...over, description: null });

    expect(screen.getByLabelText('limit')).toHaveAccessibleDescription(NOTE);
  });

  it.each(KINDS)('says it beside the lock of a deployment-set %s field', (_kind, over) => {
    renderField({ ...over, description: null, value_source: 'deployment' });

    expect(screen.getByLabelText('limit')).toHaveAccessibleDescription(
      `Set by the deployment ${NOTE}`,
    );
  });

  it('keeps the note while the configuration is read-only', () => {
    renderField({}, true);

    expect(screen.getByLabelText('limit')).toBeDisabled();
    expect(screen.getByLabelText('limit')).toHaveAccessibleDescription(`The limit ${NOTE}`);
  });

  it.each(KINDS)('says nothing on a %s field no thing may set', (_kind, over) => {
    renderField({ ...over, own_of: null });

    expect(screen.getByText('The limit')).toBeVisible();
    expect(screen.queryByText(/may set its own/)).toBeNull();
  });
});
