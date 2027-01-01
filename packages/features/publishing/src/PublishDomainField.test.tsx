import { type ApiClient, ApiError, type SettingsSchema } from '@tai42/api-client';
import { FailedRefreshBoundary } from '@tai42/studio-sdk';
import { heldWrite, unheldLineEnds } from '@tai42/test-support';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PublishDomainField } from './PublishDomainField';
import { renderWithProviders } from './test-utils';

type ValueSource = SettingsSchema['groups'][number]['fields'][number]['value_source'];

function schemaWith(value: string | null, value_source: ValueSource): SettingsSchema {
  return {
    groups: [
      {
        name: 'PublicationsSettings',
        module: 'platform.publications',
        qualname: 'platform.publications.PublicationsSettings',
        fields: [
          {
            name: 'domain',
            env_var: 'TAI_PUBLICATIONS_DOMAIN',
            accepted_env_vars: ['TAI_PUBLICATIONS_DOMAIN'],
            key_material: false,
            names_stored_refs: false,
            reload_class: 'hot',
            type: 'string',
            default: null,
            required: false,
            secret: false,
            description: null,
            nested_group: null,
            default_namespace_var: null,
            own_of: null,
            value,
            value_source,
          },
        ],
      },
    ],
  };
}

const STORED = schemaWith('pages.example.com', 'stored');
const UNSET = schemaWith(null, 'field_default');

type SaveReply = Awaited<ReturnType<ApiClient['setEnvConfig']>>;

const APPLIED: SaveReply = {
  status: 'reloaded',
  env_keys: 1,
  awaiting_respawn: [],
  fanout: { mode: 'local-only', note: 'no worker bus configured; only this worker reloaded' },
  recycle: null,
  roll_deferred: false,
  roll_deferred_to: null,
  span_release_error: null,
};
const ONE_WORKER_MISSING: SaveReply = {
  ...APPLIED,
  fanout: {
    mode: 'fleet',
    op: 'set_env',
    reachable: true,
    local_only: false,
    results: [{ name: 'worker-2', outcome: 'missing', payload: null, error: null, detail: null }],
    error: null,
  },
};

function renderField(client: Partial<ApiClient>, lineEnds = unheldLineEnds) {
  return renderWithProviders(
    <FailedRefreshBoundary noun="publishing">
      <PublishDomainField lineEnds={lineEnds} />
    </FailedRefreshBoundary>,
    {
      client: {
        getSettingsSchema: () => Promise.resolve(STORED),
        getConfigMode: () => Promise.resolve({ config_mode: 'file', read_only: false }),
        ...client,
      },
    },
  );
}

const field = () => screen.findByRole('textbox', { name: 'Publish domain' });
const save = () => screen.getByRole('button', { name: 'Save' });

describe('PublishDomainField', () => {
  it('writes the variable, reads it back and says Saved.', async () => {
    const user = userEvent.setup();
    const setEnvConfig = vi.fn(() => Promise.resolve(APPLIED));
    const getSettingsSchema = vi
      .fn<ApiClient['getSettingsSchema']>()
      .mockResolvedValueOnce(UNSET)
      .mockResolvedValue(STORED);
    renderField({ setEnvConfig, getSettingsSchema });
    const input = await field();
    expect(input).toHaveValue('');
    expect(save()).toBeDisabled();
    await user.type(input, 'pages.example.com{Enter}');
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(setEnvConfig).toHaveBeenCalledExactlyOnceWith({
      env: { TAI_PUBLICATIONS_DOMAIN: 'pages.example.com' },
    });
    expect(getSettingsSchema).toHaveBeenCalledTimes(2);
    expect(input).toHaveValue('pages.example.com');
  });

  it('deletes the variable when the field is cleared', async () => {
    const user = userEvent.setup();
    const setEnvConfig = vi.fn(() => Promise.resolve(APPLIED));
    renderField({ setEnvConfig });
    await user.clear(await field());
    await user.click(save());
    await waitFor(() => {
      expect(setEnvConfig).toHaveBeenCalledWith({ env: { TAI_PUBLICATIONS_DOMAIN: '' } });
    });
  });

  it('drops Saved. at the next edit', async () => {
    const user = userEvent.setup();
    renderField({ setEnvConfig: () => Promise.resolve(APPLIED) });
    await user.type(await field(), 'x');
    await user.click(save());
    await screen.findByText('Saved.');
    await user.type(await field(), 'y');
    expect(screen.queryByText('Saved.')).toBeNull();
  });

  it('shows the refusal and keeps what was typed', async () => {
    const user = userEvent.setup();
    const refusal = "TAI_PUBLICATIONS_DOMAIN 'a b' is refused: it must be a bare host name";
    renderField({ setEnvConfig: () => Promise.reject(new ApiError(refusal, 400)) });
    const input = await field();
    await user.clear(input);
    await user.type(input, 'a b');
    await user.click(save());
    expect(await screen.findByText(refusal)).toBeInTheDocument();
    expect(input).toHaveValue('a b');
    expect(screen.queryByText('Saved.')).toBeNull();
  });

  it("shows the fleet's report in the place of Saved. where a worker did not take the change", async () => {
    const user = userEvent.setup();
    renderField({ setEnvConfig: () => Promise.resolve(ONE_WORKER_MISSING) });
    await user.type(await field(), 'x');
    await user.click(save());
    expect(await screen.findByText(/worker-2/)).toBeInTheDocument();
    expect(screen.queryByText('Saved.')).toBeNull();
  });

  it("tells the page's line of a write refused once the field is gone", async () => {
    const user = userEvent.setup();
    const { write, refuse } = heldWrite();
    const failed = vi.fn();
    const error = new ApiError('refused', 400);
    const { unmount } = renderField({ setEnvConfig: write }, { ...unheldLineEnds, failed });
    await user.type(await field(), 'x');
    await user.click(save());
    unmount();
    await refuse(error);
    expect(failed).toHaveBeenCalledExactlyOnceWith({
      error,
      scope: 'publish domain',
      about: 'save the publish domain',
    });
  });

  it("shows the value the deployment's environment sets, with no Save", async () => {
    renderField({
      getSettingsSchema: () => Promise.resolve(schemaWith('pinned.example.com', 'deployment')),
    });
    const input = await field();
    expect(input).toBeDisabled();
    expect(input).toHaveValue('pinned.example.com');
    expect(input).toHaveAccessibleDescription("Set by the deployment's environment.");
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('is read-only with no Save where the configuration is', async () => {
    renderField({
      getConfigMode: () => Promise.resolve({ config_mode: 'kubernetes', read_only: true }),
    });
    const input = await field();
    expect(input).toBeDisabled();
    expect(input).toHaveAccessibleDescription('Configuration is read-only for this deployment.');
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('shows a failed read with Retry, which reads the setting again', async () => {
    const getSettingsSchema = vi
      .fn<ApiClient['getSettingsSchema']>()
      .mockResolvedValueOnce({ groups: [] })
      .mockResolvedValue(STORED);
    renderField({ getSettingsSchema });
    expect(
      await screen.findByText('The deployment lists no setting TAI_PUBLICATIONS_DOMAIN.'),
    ).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(await field()).toHaveValue('pages.example.com');
  });
});
