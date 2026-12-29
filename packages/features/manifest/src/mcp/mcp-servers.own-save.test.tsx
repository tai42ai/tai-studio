/** Whether a server move under unsaved edits is the editor's own save, or another's change. */
import { ApiError } from '@tai42/api-client';
import { heldWrite, refocusWindow, settleReads } from '@tai42/test-support';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { McpServersSection } from './mcp-servers';
import {
  MANIFEST_CONFIGURED,
  MCP_SCHEMA,
  reload,
  renderWithProviders,
  SECRET_SCHEMA,
  status,
  withEnvBlank,
  withEnvMarker,
} from './test-utils-mcp-servers';

const CONFLICT = /changed on the server while you had unsaved edits/;

/** The preserved manifest with one server of this title. */
function storing(title: string) {
  return { ...MANIFEST_CONFIGURED, mcp: [{ title, config: { command: 'run' } }] };
}

/** The editor over a stored `srv`, its Title typed on with `A` and that save sent. */
async function sendA() {
  const user = userEvent.setup();
  const save = heldWrite();
  const read = vi.fn().mockResolvedValue(storing('srv'));
  renderWithProviders(<McpServersSection />, {
    client: {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: read,
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      setMcpConfig: save.write,
    },
  });
  await screen.findByTestId('mcp-entry-0');
  const title = (): HTMLElement =>
    within(screen.getByTestId('mcp-entry-0')).getByLabelText('Title');
  const type = (text: string): Promise<void> => user.type(title(), text);
  const press = (): Promise<void> =>
    user.click(screen.getByRole('button', { name: 'Save config' }));
  /** The save lands, and the re-read it starts serves `stored`. */
  const land = async (stored: string): Promise<void> => {
    read.mockResolvedValue(storing(stored));
    await save.land(reload(0));
  };
  /** A background read serves `stored`. */
  const serve = async (stored: string): Promise<void> => {
    read.mockResolvedValue(storing(stored));
    refocusWindow();
    await settleReads();
  };
  await type('A');
  await press();
  expect(save.write).toHaveBeenCalledOnce();
  return { save, read, title, type, press, land, serve };
}

describe("another's change is a conflict", () => {
  it('where it puts back an older save of this editor', async () => {
    const { title, type, land, serve } = await sendA();
    await land('srvA');
    await serve('other');
    expect(title()).toHaveValue('other');
    await type('Z');
    await serve('srvA');
    expect(title()).toHaveValue('otherZ');
    expect(screen.getByText(CONFLICT)).toBeInTheDocument();
  });

  it('that stays said where it then puts back an older save', async () => {
    const { type, land, serve } = await sendA();
    await land('srvA');
    await type('Z');
    await serve('other');
    expect(screen.getByText(CONFLICT)).toBeInTheDocument();
    await serve('srvA');
    expect(screen.getByText(CONFLICT)).toBeInTheDocument();
  });

  it('where it stores what a refused save of this editor sent', async () => {
    const { save, type, serve } = await sendA();
    await save.refuse(new ApiError('refused', 400));
    await type('Z');
    await serve('srvA');
    expect(screen.getByText(CONFLICT)).toBeInTheDocument();
  });
});

describe("the editor's own save is no conflict", () => {
  it('where it is read back before its answer', async () => {
    const { save, title, type, serve } = await sendA();
    await type('Z');
    await serve('srvA');
    expect(screen.queryByText(CONFLICT)).not.toBeInTheDocument();
    await save.land(reload(0));
    expect(title()).toHaveValue('srvAZ');
    expect(screen.queryByText(CONFLICT)).not.toBeInTheDocument();
  });

  it('where it is read back only after a re-read that failed', async () => {
    const { save, read, title, type, serve } = await sendA();
    await type('Z');
    read.mockRejectedValueOnce(new ApiError('bad gateway', 502));
    await save.land(reload(0));
    await serve('srvA');
    expect(title()).toHaveValue('srvAZ');
    expect(screen.queryByText(CONFLICT)).not.toBeInTheDocument();
  });

  it('where it is the second in a row', async () => {
    const { title, type, press, land } = await sendA();
    await type('B');
    await land('srvA');
    await press();
    await type('C');
    await land('srvAB');
    expect(title()).toHaveValue('srvABC');
    expect(screen.queryByText(CONFLICT)).not.toBeInTheDocument();
  });

  it.each([500, 502])('where it landed but was answered %i', async (answer) => {
    const { save, title, type, serve } = await sendA();
    await save.refuse(new ApiError('Internal Server Error', answer));
    await type('Z');
    await serve('srvA');
    expect(title()).toHaveValue('srvAZ');
    expect(screen.queryByText(CONFLICT)).not.toBeInTheDocument();
  });

  it('where it landed but was answered 500 after more was typed', async () => {
    const { save, title, type, serve } = await sendA();
    await type('Z');
    await save.refuse(new ApiError('Internal Server Error', 500));
    await serve('srvA');
    expect(title()).toHaveValue('srvAZ');
    expect(screen.queryByText(CONFLICT)).not.toBeInTheDocument();
  });

  it('where the server reads its keys back in another order', async () => {
    const user = userEvent.setup();
    const read = vi.fn().mockResolvedValue(storing('srv'));
    renderWithProviders(<McpServersSection />, {
      client: {
        getMcpStatus: vi.fn().mockResolvedValue(status()),
        getManifestPreserved: read,
        getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
        listExtensions: vi.fn().mockResolvedValue([]),
        setMcpConfig: vi.fn().mockResolvedValue(reload(0)),
      },
    });
    await screen.findByTestId('mcp-entry-0');
    await user.click(screen.getByRole('button', { name: 'JSON' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'MCP config' }), {
      target: { value: '[{"title":"typed","config":{"command":"run"},"managed":null}]' },
    });
    read.mockResolvedValue({
      ...MANIFEST_CONFIGURED,
      mcp: [{ managed: null, title: 'typed', config: { command: 'run' } }],
    });
    await user.click(screen.getByRole('button', { name: 'Save config' }));
    expect(await screen.findByText(/^Saved \(/)).toBeInTheDocument();
    expect(screen.queryByText(CONFLICT)).not.toBeInTheDocument();
    // No unsaved draft is left: the view switches with no confirm.
    await user.click(screen.getByRole('button', { name: 'Form' }));
    expect(await screen.findByTestId('mcp-entry-0')).toBeInTheDocument();
  });

  it('where its manifest write landed and the delete of a generated key was then refused', async () => {
    const user = userEvent.setup({ delay: null });
    const sent = [{ title: 'srv', config: { env: {} } }];
    const read = vi.fn().mockResolvedValueOnce(withEnvBlank).mockResolvedValue(withEnvMarker);
    const setMcpConfig = vi.fn().mockResolvedValue(reload(0));
    renderWithProviders(<McpServersSection />, {
      client: {
        getMcpStatus: vi.fn().mockResolvedValue(status()),
        getManifestPreserved: read,
        getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
        listExtensions: vi.fn().mockResolvedValue([]),
        getEnvConfig: vi.fn().mockResolvedValue({ env: {}, secret_keys: [], deployment_keys: [] }),
        setMcpSecretEnv: vi.fn().mockResolvedValue(reload(1)),
        setMcpConfig,
        setEnvConfig: vi.fn().mockRejectedValue(new ApiError('delete refused', 400)),
      },
    });
    await user.type(await screen.findByLabelText('API_KEY'), 'plaintext');
    await user.click(screen.getByRole('button', { name: 'Use secret' }));
    await screen.findByRole('button', { name: 'Change reference' });
    await user.click(screen.getByRole('button', { name: 'Remove entry 1' }));
    await user.click(screen.getByRole('button', { name: 'Save config' }));
    expect(await screen.findByText(/delete refused/)).toBeInTheDocument();
    expect(setMcpConfig).toHaveBeenCalledExactlyOnceWith(sent);

    const title = screen.getByLabelText('Title');
    await user.type(title, 'Z');
    read.mockResolvedValue({ ...withEnvBlank, mcp: sent });
    refocusWindow();
    await settleReads();
    expect(title).toHaveValue('srvZ');
    expect(screen.queryByText(CONFLICT)).not.toBeInTheDocument();
  });
});
