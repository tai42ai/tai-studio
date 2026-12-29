import { type ApiClient, ApiError, type MemberActionDescriptor } from '@tai42/api-client';
import { ApiProvider, AuthProvider, NavigationProvider, ThemeProvider } from '@tai42/studio-sdk';
import { completionOwed, goBack, heldWrite, refusalReaders, standOn } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ActionDialog } from './ActionDialog';

/**
 * The provider stack ActionDialog expects at runtime: a retry-disabled QueryClient
 * (so an invoke rejection lands as an error on the first attempt), the API context
 * feeding the stub client, the theme context the design system reads, plus the auth
 * and navigation contexts the shared SDK components assume.
 */
function wrapper(client: ApiClient): (props: { children: ReactNode }) => ReactElement {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }): ReactElement => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ApiProvider value={{ ...refusalReaders, ...client }}>
          <ThemeProvider>
            <NavigationProvider
              value={{
                navigate: vi.fn(),
                resolvePath: () => '/x',
                navigatePlugin: vi.fn(),
                resolvePluginPath: () => '/x',
              }}
            >
              {children}
            </NavigationProvider>
          </ThemeProvider>
        </ApiProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

const emptySchema = { type: 'object', properties: {} };

/** Build an opaque descriptor with only what ActionDialog reads. */
function descriptor(overrides: Partial<MemberActionDescriptor>): MemberActionDescriptor {
  return {
    key: 'act-x',
    label: 'Run action',
    provider_name: 'Alpha',
    scope: 'page',
    destructive: false,
    ends_account: null,
    input_schema: emptySchema,
    result_schema: emptySchema,
    ...overrides,
  } as unknown as MemberActionDescriptor;
}

function renderDialog(
  client: ApiClient,
  props: {
    descriptor: MemberActionDescriptor;
    targetHandle?: string | null;
  },
): Record<'onClose' | 'onCompleted' | 'onOwed', ReturnType<typeof vi.fn>> {
  const onClose = vi.fn();
  const onCompleted = vi.fn();
  const onOwed = vi.fn();
  render(
    <ActionDialog
      descriptor={props.descriptor}
      targetHandle={props.targetHandle ?? null}
      member={null}
      onClose={onClose}
      onCompleted={onCompleted}
      onOwed={onOwed}
    />,
    { wrapper: wrapper(client) },
  );
  return { onClose, onCompleted, onOwed };
}

describe('ActionDialog input validation', () => {
  const inputSchema = {
    type: 'object',
    properties: { note: { type: 'string', title: 'Note' } },
    required: ['note'],
  };

  it('blocks the invoke and keeps the form open when required input is missing', async () => {
    const invokeMemberAction = vi.fn().mockResolvedValue({ result: {} });
    const client = { invokeMemberAction } as unknown as ApiClient;
    renderDialog(client, {
      descriptor: descriptor({ key: 'act-note', label: 'Set note', input_schema: inputSchema }),
    });

    // The declared input renders through the platform SchemaForm.
    expect(await screen.findByTestId('member-action-act-note')).toBeInTheDocument();
    // Submitting with the required field empty must validate and refuse to invoke.
    await userEvent.click(screen.getByRole('button', { name: 'Set note' }));
    expect(invokeMemberAction).not.toHaveBeenCalled();
    // The form is still shown (no result phase reached).
    expect(screen.getByTestId('member-action-act-note')).toBeInTheDocument();
  });

  it('invokes with the typed input once the required field is filled', async () => {
    const invokeMemberAction = vi.fn().mockResolvedValue({ result: {} });
    const client = { invokeMemberAction } as unknown as ApiClient;
    renderDialog(client, {
      descriptor: descriptor({ key: 'act-note', label: 'Set note', input_schema: inputSchema }),
      targetHandle: 'handle-1',
    });

    const form = await screen.findByTestId('member-action-act-note');
    const control = form.querySelector('input, textarea');
    expect(control).not.toBeNull();
    await userEvent.type(control as HTMLElement, 'hello');
    await userEvent.click(screen.getByRole('button', { name: 'Set note' }));

    await waitFor(() => {
      expect(invokeMemberAction).toHaveBeenCalledWith({
        action_key: 'act-note',
        target_handle: 'handle-1',
        input: { note: 'hello' },
      });
    });
  });

  it('after a refused invoke, an invoke blocked by a malformed input shows that error and no refusal', async () => {
    const refusal = 'no member with that email';
    const invokeMemberAction = vi.fn().mockRejectedValue(new Error(refusal));
    const client = { invokeMemberAction } as unknown as ApiClient;
    renderDialog(client, {
      descriptor: descriptor({
        key: 'act-email',
        label: 'Set email',
        input_schema: {
          type: 'object',
          properties: { email: { type: 'string', format: 'email', title: 'Email' } },
        },
      }),
    });

    const form = await screen.findByTestId('member-action-act-email');
    const control = form.querySelector('input') as HTMLElement;
    await userEvent.type(control, 'a@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Set email' }));
    expect(await screen.findByText(refusal)).toBeInTheDocument();

    await userEvent.clear(control);
    await userEvent.type(control, 'nope');
    await userEvent.click(screen.getByRole('button', { name: 'Set email' }));

    expect(await screen.findByText(/must be a valid email address/)).toBeInTheDocument();
    expect(screen.queryByText(refusal)).not.toBeInTheDocument();
    expect(invokeMemberAction).toHaveBeenCalledOnce();
  });
});

describe('ActionDialog close gestures', () => {
  it('closes on the Cancel button without invoking', async () => {
    const invokeMemberAction = vi.fn().mockResolvedValue({ result: {} });
    const client = { invokeMemberAction } as unknown as ApiClient;
    const { onClose } = renderDialog(client, { descriptor: descriptor({}) });

    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(invokeMemberAction).not.toHaveBeenCalled();
  });

  it('closes on the Escape light-dismiss gesture', async () => {
    const client = {
      invokeMemberAction: vi.fn().mockResolvedValue({ result: {} }),
    } as unknown as ApiClient;
    const { onClose } = renderDialog(client, { descriptor: descriptor({}) });

    await screen.findByRole('button', { name: 'Run action' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
  });
});

describe('ActionDialog invoke', () => {
  it('shows a run prompt for a no-input action and surfaces a failed invoke loudly', async () => {
    const invokeMemberAction = vi.fn().mockRejectedValue(new Error('invoke failed'));
    const client = { invokeMemberAction } as unknown as ApiClient;
    renderDialog(client, { descriptor: descriptor({ label: 'Run action' }) });

    // No declared input → a run prompt instead of a form.
    expect(await screen.findByText('Run this action now?')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Run action' }));

    expect(await screen.findByText('invoke failed')).toBeInTheDocument();
    // The error phase is not the result phase: the action can still be retried.
    expect(screen.queryByTestId('member-action-result')).toBeNull();
  });

  it('takes a destructive action through a confirm step before invoking', async () => {
    const invokeMemberAction = vi.fn().mockResolvedValue({ result: {} });
    const client = { invokeMemberAction } as unknown as ApiClient;
    renderDialog(client, {
      descriptor: descriptor({ key: 'act-remove', label: 'Remove', destructive: true }),
    });

    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    // First submit of a destructive action reveals the confirm step, not the invoke.
    expect(await screen.findByTestId('member-action-confirm')).toBeInTheDocument();
    expect(invokeMemberAction).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(invokeMemberAction).toHaveBeenCalledTimes(1);
    });
  });

  it('renders the schema-driven result and closes through Done', async () => {
    const invokeMemberAction = vi
      .fn()
      .mockResolvedValue({ result: { link: 'https://host/x#t=1' } });
    const client = { invokeMemberAction } as unknown as ApiClient;
    const { onClose, onCompleted } = renderDialog(client, {
      descriptor: descriptor({
        label: 'Invite',
        result_schema: { type: 'object', properties: { link: { type: 'string', title: 'Link' } } },
      }),
    });

    await userEvent.click(await screen.findByRole('button', { name: 'Invite' }));
    expect(await screen.findByTestId('member-action-result-link')).toBeInTheDocument();
    await waitFor(() => {
      expect(onCompleted).toHaveBeenCalledTimes(1);
    });
    // The result phase is undismissable: only Done closes it.
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('ActionDialog provider name', () => {
  it('describes the input dialog by the provider the action acts through', async () => {
    const client = {
      invokeMemberAction: vi.fn().mockResolvedValue({ result: {} }),
    } as unknown as ApiClient;
    renderDialog(client, { descriptor: descriptor({ provider_name: 'Beta' }) });

    expect(await screen.findByRole('dialog', { name: 'Run action' })).toHaveAccessibleDescription(
      'Beta',
    );
  });

  it('describes the result dialog by the provider the action acted through', async () => {
    const client = {
      invokeMemberAction: vi.fn().mockResolvedValue({ result: { link: 'https://host/x#t=1' } }),
    } as unknown as ApiClient;
    renderDialog(client, {
      descriptor: descriptor({
        label: 'Invite',
        provider_name: 'Beta',
        result_schema: { type: 'object', properties: { link: { type: 'string', title: 'Link' } } },
      }),
    });

    await userEvent.click(await screen.findByRole('button', { name: 'Invite' }));
    await screen.findByTestId('member-action-result-link');
    expect(screen.getByRole('dialog', { name: 'Invite' })).toHaveAccessibleDescription('Beta');
  });
});

describe('ActionDialog input not ready', () => {
  it('invokes nothing while a field of the input holds a refused attachment link', async () => {
    const user = userEvent.setup();
    const invokeMemberAction = vi.fn().mockResolvedValue({ result: {} });
    renderDialog({ invokeMemberAction } as unknown as ApiClient, {
      descriptor: descriptor({
        input_schema: {
          type: 'object',
          properties: {
            files: { type: 'array', title: 'Files', items: { 'x-tai42-attachment': true } },
          },
        },
      }),
    });
    const entry = await screen.findByRole('textbox', { name: 'Image URL or stored file' });
    await user.type(entry, 'ftp://example.com/a.png{Enter}');
    const run = screen.getByRole('button', { name: 'Run action' });
    expect(run).toHaveAttribute('aria-disabled', 'true');
    expect(run).not.toHaveAttribute('disabled');
    await user.click(run);
    expect(invokeMemberAction).not.toHaveBeenCalled();

    await user.clear(entry);
    await user.click(run);
    await waitFor(() => {
      expect(invokeMemberAction).toHaveBeenCalledTimes(1);
    });
  });
});

describe('ActionDialog while the action runs', () => {
  it('cannot be left, so its one-time result is shown', async () => {
    const user = userEvent.setup({ delay: null });
    const invoke = heldWrite();
    standOn('/members');
    const { onClose } = renderDialog({ invokeMemberAction: invoke.write } as unknown as ApiClient, {
      descriptor: descriptor({
        result_schema: {
          type: 'object',
          properties: { code: { type: 'string', title: 'Code' } },
        },
      }),
    });
    await user.click(screen.getByRole('button', { name: 'Run action' }));
    expect(invoke.write).toHaveBeenCalledTimes(1);

    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    await goBack();
    expect(window.location.pathname).toBe('/members');
    await invoke.land({ result: { code: 'once-7' } });
    expect(screen.getByText('once-7')).toBeInTheDocument();
    await goBack();
    expect(window.location.pathname).toBe('/members');
    expect(screen.getByText('once-7')).toBeInTheDocument();
  });

  it('can be left once the action is refused', async () => {
    const user = userEvent.setup({ delay: null });
    const { onClose } = renderDialog(
      {
        invokeMemberAction: vi.fn().mockRejectedValue(new ApiError('member is gone', 404)),
      } as unknown as ApiClient,
      { descriptor: descriptor({}) },
    );
    await user.click(screen.getByRole('button', { name: 'Run action' }));
    expect(await screen.findByText('member is gone')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('ActionDialog on an action that landed with its completion owed', () => {
  it("hands back the server's text, and keeps every other 503 as a refusal", async () => {
    const owed = 'the member was removed; their sessions are not yet closed';
    const starting = new ApiError('the worker is starting', 503, undefined, undefined, {
      error: 'the worker is starting',
    });
    const invokeMemberAction = vi
      .fn()
      .mockRejectedValueOnce(starting)
      .mockRejectedValueOnce(completionOwed(owed));
    const { onOwed, onCompleted } = renderDialog({ invokeMemberAction } as unknown as ApiClient, {
      descriptor: descriptor({}),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Run action' }));
    expect(await screen.findByText('the worker is starting')).toBeInTheDocument();
    expect(onOwed).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Run action' }));
    await waitFor(() => {
      expect(onOwed.mock.calls).toEqual([[owed]]);
    });
    expect(onCompleted).not.toHaveBeenCalled();
  });
});
