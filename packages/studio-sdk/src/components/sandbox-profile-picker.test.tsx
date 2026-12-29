/** `SandboxProfilePicker` over a stub profiles read: its options, each read state, and the shared read. */
import type { ApiClient, SandboxProfile } from '@tai42/api-client';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { projectionReaching, writeSession } from '../hooks/test-write-session';
import { FailedRefreshBoundary } from './failed-refresh-notice';
import {
  SandboxProfilePicker,
  type SandboxProfilePickerProps,
  sandboxProfilesKey,
  sandboxProfilesQuery,
} from './sandbox-profile-picker';
import {
  forbiddenRead,
  pendingRead,
  renderInRefreshBoundary,
  stubQuery,
} from './test-picker-reads';

const LINE = 'Sessions run with these limits.';

function profile(overrides: Partial<SandboxProfile>): SandboxProfile {
  return {
    name: 'small',
    network: 'egress',
    cpu: 2,
    memory_mb: 512,
    idle_seconds: 600,
    ...overrides,
  } as SandboxProfile;
}

const loaded = (...items: SandboxProfile[]) => stubQuery({ data: { items } });

function renderPicker(props: Partial<SandboxProfilePickerProps> = {}) {
  const onValueChange = vi.fn();
  renderInRefreshBoundary(
    <SandboxProfilePicker
      query={loaded(profile({}))}
      value={null}
      onValueChange={onValueChange}
      description={LINE}
      {...props}
    />,
  );
  return { onValueChange, user: userEvent.setup() };
}

const combobox = () => screen.getByRole('combobox', { name: 'Sandbox profile' });

describe('SandboxProfilePicker', () => {
  it("offers the deployment's default first, then each profile with its limits", async () => {
    const { user } = renderPicker({
      query: loaded(
        profile({}),
        profile({ name: 'open', network: null, cpu: null, memory_mb: null, idle_seconds: 1800 }),
      ),
    });
    expect(combobox()).toHaveTextContent('Deployment default');
    expect(combobox()).toHaveAccessibleDescription(LINE);
    await user.click(combobox());
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Deployment default',
      'small — egress · 2 cpu · 512 MiB · idle 600 s',
      "open — Person's reach · default cpu · default MiB · idle 1800 s",
    ]);
  });

  it('reports the name picked by keyboard', async () => {
    const { onValueChange, user } = renderPicker();
    await user.tab();
    expect(combobox()).toHaveFocus();
    await user.keyboard('{Enter}{ArrowDown}{Enter}');
    expect(onValueChange).toHaveBeenCalledWith('small');
  });

  it("reports no name for the deployment's default", async () => {
    const { onValueChange, user } = renderPicker({ value: 'small' });
    await user.click(combobox());
    await user.click(screen.getByRole('option', { name: 'Deployment default' }));
    expect(onValueChange).toHaveBeenCalledWith(null);
  });

  it('keeps a stored name the list does not hold', async () => {
    const { user } = renderPicker({ value: 'gone' });
    expect(combobox()).toHaveTextContent('gone');
    await user.click(combobox());
    expect(screen.getByRole('option', { name: 'gone' })).toBeInTheDocument();
  });

  it('is disabled while the list is read, the stored name shown', () => {
    renderPicker({ query: stubQuery(pendingRead), value: 'small' });
    expect(combobox()).toBeDisabled();
    expect(combobox()).toHaveTextContent('small');
  });

  it('is disabled where the host says so', () => {
    renderPicker({ disabled: true });
    expect(combobox()).toBeDisabled();
  });

  it('says a failed opening read with Retry', async () => {
    const query = stubQuery<{ items: SandboxProfile[] }>({
      isError: true,
      error: new Error('profiles down'),
    });
    const { user } = renderPicker({ query });
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('group', { name: 'Sandbox profile' })).toHaveTextContent(
      'profiles down',
    );
    await user.click(screen.getByRole('button', { name: /Retry/ }));
    expect(query.refetch).toHaveBeenCalledOnce();
  });

  it.each([
    ['the opening read', undefined, 'small', 'small stays set.'],
    ['a re-read', { items: [profile({})] }, null, 'Deployment default stays set.'],
  ])(
    "says %s is outside the caller's access in place of the select, the stored choice named",
    async (_read, data, value, kept) => {
      render(
        <FailedRefreshBoundary noun="this form">
          <SandboxProfilePicker
            query={stubQuery({ data, ...forbiddenRead })}
            value={value}
            onValueChange={vi.fn()}
            description={LINE}
          />
        </FailedRefreshBoundary>,
        { wrapper: writeSession({}, { projection: projectionReaching() }) },
      );
      expect(await screen.findByRole('status')).toHaveTextContent(
        `${kept} Picking another is outside your access — it needs read access to sandbox profiles.`,
      );
      expect(screen.getByRole('group', { name: 'Sandbox profile' })).toBeInTheDocument();
      expect(screen.queryByRole('combobox')).toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.queryByRole('button', { name: /Retry/ })).toBeNull();
    },
  );

  it("says a failed re-read on the host's line, the list kept", () => {
    renderPicker({
      query: stubQuery({
        data: { items: [profile({})] },
        isError: true,
        error: new Error('profiles down'),
      }),
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not refresh this form: profiles down',
    );
    expect(combobox()).toBeEnabled();
  });

  it("shows the server's refusal under the select", () => {
    renderPicker({ value: 'small', error: 'sandbox_profile small is not yours' });
    expect(combobox()).toBeInvalid();
    expect(screen.getByRole('alert')).toHaveTextContent('sandbox_profile small is not yours');
  });
});

describe('sandboxProfilesQuery', () => {
  it('reads the profiles under the shared key, passing the signal on', async () => {
    const listSandboxProfiles = vi.fn(() => Promise.resolve({ items: [] }));
    const query = sandboxProfilesQuery({ listSandboxProfiles } as unknown as ApiClient);
    expect(query.queryKey).toBe(sandboxProfilesKey);
    const { signal } = new AbortController();
    await query.queryFn({ signal });
    expect(listSandboxProfiles).toHaveBeenCalledWith(signal);
  });
});
