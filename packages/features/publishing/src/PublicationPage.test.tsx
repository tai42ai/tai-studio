/**
 * A publication's page over a stub client: what each caller and each kind is shown, the one save
 * of its settings, and where a landed rename or delete takes it.
 */
import {
  type ApiClient,
  ApiError,
  type MeProjection,
  type Publication,
  type PublicationAppLane,
} from '@tai42/api-client';
import { useAppNavigate, useWriteLine } from '@tai42/studio-sdk';
import { heldWrite, sandboxProfile } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { PublicationPage } from './PublicationPage';
import { EDITOR, publication, publishingFacts, renderWithProviders, VIEWER } from './test-utils';

/** A signed-in person, whose account a publication may run as. */
const OWNER: MeProjection = {
  ...EDITOR,
  principal: { user_id: 'u-alice', kind: 'human', display_name: 'Alice' },
};
const SHAREE: MeProjection = {
  ...OWNER,
  user_id: 'u-bob',
  principal: { user_id: 'u-bob', kind: 'human', display_name: 'Bob' },
};
const NO_ACCESS_CONTROL: MeProjection = {
  ...EDITOR,
  access_control_enabled: false,
  admin: true,
  routes: [],
};

const OFF = new ApiError(
  'publishing requires TAI_PUBLIC_BASE_URL to be set',
  501,
  'publishing-not-configured',
);

const EMPTY_LANE: PublicationAppLane = {
  state: 'nothing published',
  version: null,
  held_version: null,
  held_profile: null,
  started_at: null,
  start_error: null,
  start_output: null,
};

/** The page in a host that follows its moves, as the screens that open it do. */
function Host({ onDeleted }: { readonly onDeleted: () => void }): ReactNode {
  const [name, setName] = useState('notes');
  const navigate = useAppNavigate();
  const { ends, line } = useWriteLine(name);
  return (
    <PublicationPage
      name={name}
      back={{ label: 'Back to publishing', to: 'publishing', search: { q: 'no' } }}
      onRenamed={(newName) => {
        navigate('publishing', { publication: newName });
        setName(newName);
      }}
      onDeleted={() => {
        navigate('publishing', {});
        onDeleted();
      }}
      lineEnds={ends}
      refusalLine={line}
    />
  );
}

function open(
  stored: Partial<Publication> = {},
  {
    projection = OWNER,
    client = {},
  }: { projection?: MeProjection; client?: Partial<ApiClient> } = {},
) {
  const onDeleted = vi.fn();
  const view = renderWithProviders(<Host onDeleted={onDeleted} />, {
    projection,
    client: {
      getPublication: (name) => Promise.resolve(publication({ ...stored, name })),
      getPublishing: () => Promise.resolve(publishingFacts()),
      listPublicationVersions: () => Promise.resolve([]),
      getPublicationApp: () =>
        Promise.resolve({ live: EMPTY_LANE, test: EMPTY_LANE, sandbox_profile: null }),
      listSandboxProfiles: () => Promise.resolve({ items: [] }),
      listTools: () => Promise.resolve(['echo']),
      listTokensPayload: () => Promise.resolve([]),
      ...client,
    },
  });
  return { ...view, onDeleted };
}

const user = userEvent.setup({ delay: null });
const cards = () => screen.getAllByRole('heading', { level: 2 }).map((title) => title.textContent);
const domainField = () => screen.findByRole('textbox', { name: 'Custom domain' });
const saveButton = () => screen.getByRole('button', { name: 'Save settings' });

/** Waits for the owner's page, its acts drawn. */
async function opened(): Promise<void> {
  await screen.findByRole('button', { name: 'Save settings' });
}

describe('PublicationPage: what it shows', () => {
  it('heads the page with the way back, the name and the kind', async () => {
    open();
    expect(await screen.findByText('Files')).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'notes' })).toBeVisible();
    expect(screen.getByText('Publishing')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to publishing' })).toHaveAttribute(
      'href',
      '/publishing?q=no',
    );
    expect(screen.queryByText('Disabled by an administrator')).not.toBeInTheDocument();
  });

  it('says that an administrator disabled it', async () => {
    open({ enabled: false });
    expect(await screen.findByText('Disabled by an administrator')).toBeVisible();
  });

  it.each([
    ['files', ['Address', 'Versions', 'Tools', 'Sharing', 'Delete']],
    ['app', ['Address', 'Versions', 'App', 'Tools', 'Sharing', 'Delete']],
    ['chat', ['Address', 'Target', 'Tools', 'Sharing', 'Delete']],
  ])('gives a publication of the kind %s its cards', async (kind, expected) => {
    open({ kind });
    await opened();
    expect(cards()).toEqual(expected);
  });

  it("names a page kind by its label and its target by the kind's help", async () => {
    open({ kind: 'chat', settings: { ...publication().settings, target: 'main' } });
    const target = await screen.findByRole('textbox', { name: 'Target' });
    expect(target).toHaveValue('main');
    expect(target).toHaveAccessibleDescription(
      'The identity of one of your web routes. The chat answers at the new address.',
    );
    expect(screen.getByText('Chat')).toBeVisible();
  });

  it('shows the target without help where the deployment has the kind no more', async () => {
    open({ kind: 'board', settings: { ...publication().settings, target: 'main' } });
    const target = await screen.findByRole('textbox', { name: 'Target' });
    expect(target).toHaveValue('main');
    expect(target).not.toHaveAccessibleDescription();
  });

  it('is read-only for a person it is shared with', async () => {
    open({ kind: 'app', runs_as: null }, { projection: SHAREE });
    expect(
      await screen.findByText('Shared with you. Only its owner can change this publication.'),
    ).toHaveAttribute('role', 'status');
    expect(await domainField()).toHaveAttribute('readonly');
    expect(cards()).toEqual(['Address', 'Versions', 'App', 'Tools']);
    for (const name of ['Save settings', 'Rename…', 'Share…', 'Delete…']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByText('Runs as')).not.toBeInTheDocument();
    expect(screen.queryByText(/Tools are paused/)).not.toBeInTheDocument();
  });

  it('says so to an owner whose access does not reach the save', async () => {
    open({}, { projection: { ...VIEWER, principal: OWNER.principal } });
    expect(
      await screen.findByText(
        'Saving these settings is outside your access — it needs write access to publications.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Save settings' })).not.toBeInTheDocument();
  });

  it.each(['getPublication', 'getPublishing'] as const)(
    'shows the off note under the way back where %s says publishing is off',
    async (read) => {
      open({}, { client: { [read]: () => Promise.reject(OFF) } });
      const note = await screen.findByTestId('feature-disabled');
      expect(note).toHaveTextContent('Publishing is not configured');
      expect(note).toHaveTextContent('publishing requires TAI_PUBLIC_BASE_URL to be set');
      expect(screen.getByRole('link', { name: 'Back to publishing' })).toBeVisible();
      expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    },
  );

  it('reads again on Retry after a failed opening read', async () => {
    const getPublication = vi
      .fn<ApiClient['getPublication']>()
      .mockRejectedValueOnce(new ApiError('the store is away', 503))
      .mockResolvedValue(publication());
    open({}, { client: { getPublication } });
    expect(await screen.findByText('the store is away')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await opened();
  });
});

describe('PublicationPage: the save of its settings', () => {
  it('sends every setting shown and says what it stored', async () => {
    const savePublicationSettings = vi.fn<ApiClient['savePublicationSettings']>(() =>
      Promise.resolve({
        domain: 'docs.example.org',
        tools: ['echo'],
        sandbox_profile: null,
        target: null,
        runs_as: 'u-alice',
      }),
    );
    const stored = { ...publication().settings, tools: ['echo'] };
    let settings = stored;
    open(
      {},
      {
        client: {
          savePublicationSettings: (name, body) => {
            settings = { ...stored, domain: 'docs.example.org' };
            return savePublicationSettings(name, body);
          },
          getPublication: () => Promise.resolve(publication({ settings })),
        },
      },
    );
    await opened();
    await user.type(await domainField(), 'Docs.example.org{Enter}');
    expect(await screen.findByText('Saved.')).toHaveAttribute('role', 'status');
    expect(savePublicationSettings).toHaveBeenCalledExactlyOnceWith('notes', {
      domain: 'Docs.example.org',
      tools: ['echo'],
      runs_as: null,
    });
    expect(screen.getByText("docs.example.org is this publication's custom domain.")).toBeVisible();
    expect(await domainField()).toHaveValue('docs.example.org');

    await user.type(await domainField(), 'x');
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
  });

  it("sends an app's profile, its tools and the key they run as, as they were picked", async () => {
    const savePublicationSettings = vi.fn<ApiClient['savePublicationSettings']>(() =>
      Promise.resolve({ ...publication().settings, runs_as: 'k-reports' }),
    );
    const key = {
      user_id: 'k-reports',
      scopes: [],
      description: 'Reports',
      policy_data: { owner_user_id: 'u-alice' },
    } as unknown as Awaited<ReturnType<ApiClient['listTokensPayload']>>[number];
    open(
      { kind: 'app', settings: { ...publication().settings, tools: ['echo'] } },
      {
        client: {
          savePublicationSettings,
          listSandboxProfiles: () => Promise.resolve({ items: [sandboxProfile()] }),
          listTokensPayload: () => Promise.resolve([key]),
        },
      },
    );
    await opened();
    const pick = async (label: string, option: RegExp) => {
      const box = await screen.findByRole('combobox', { name: label });
      await waitFor(() => {
        expect(box).toBeEnabled();
      });
      await user.click(box);
      await user.click(await screen.findByRole('option', { name: option }));
      await waitFor(() => {
        expect(box).toHaveTextContent(option);
      });
    };
    await pick('Sandbox profile', /small/);
    await pick('Runs as', /k-reports/);
    await user.click(screen.getByRole('button', { name: 'Remove tool echo' }));
    await user.click(saveButton());
    expect(savePublicationSettings).toHaveBeenCalledExactlyOnceWith('notes', {
      domain: null,
      tools: [],
      sandbox_profile: 'small',
      runs_as: 'k-reports',
    });
  });

  it("sends a page kind's target as it was typed", async () => {
    const savePublicationSettings = vi.fn<ApiClient['savePublicationSettings']>(() =>
      Promise.resolve({ ...publication().settings, target: 'main', runs_as: 'u-alice' }),
    );
    open({ kind: 'chat' }, { client: { savePublicationSettings } });
    await user.type(await screen.findByRole('textbox', { name: 'Target' }), 'main{Enter}');
    expect(savePublicationSettings).toHaveBeenCalledExactlyOnceWith('notes', {
      domain: null,
      tools: [],
      target: 'main',
      runs_as: null,
    });
  });

  it('takes no second save while one runs', async () => {
    const held = heldWrite();
    open({}, { client: { savePublicationSettings: held.write } });
    await opened();
    await user.click(saveButton());
    expect(await screen.findByRole('button', { name: /Saving…/ })).toBeVisible();
    await user.type(await domainField(), '{Enter}');
    expect(held.write).toHaveBeenCalledOnce();
  });

  it('saves a transferred publication unedited, to run its tools as the new owner', async () => {
    let runsAs: string | null = null;
    const savePublicationSettings = vi.fn<ApiClient['savePublicationSettings']>(() => {
      runsAs = 'u-alice';
      return Promise.resolve({ ...publication().settings, runs_as: runsAs });
    });
    open(
      {},
      {
        client: {
          savePublicationSettings,
          getPublication: () => Promise.resolve(publication({ runs_as: runsAs })),
        },
      },
    );
    const paused = 'Tools are paused since the transfer. Save to run them as you.';
    expect(await screen.findByText(paused)).toBeVisible();
    await user.click(saveButton());
    await waitFor(() => {
      expect(screen.queryByText(paused)).not.toBeInTheDocument();
    });
    expect(savePublicationSettings).toHaveBeenCalledWith(
      'notes',
      expect.objectContaining({ runs_as: null }),
    );
  });

  it('shows and sends nothing of a key with access control off', async () => {
    const savePublicationSettings = vi.fn<ApiClient['savePublicationSettings']>(() =>
      Promise.resolve({ ...publication().settings, runs_as: null }),
    );
    open({ runs_as: null }, { projection: NO_ACCESS_CONTROL, client: { savePublicationSettings } });
    await opened();
    expect(screen.queryByText('Runs as')).not.toBeInTheDocument();
    expect(screen.queryByText(/Tools are paused/)).not.toBeInTheDocument();
    await user.click(saveButton());
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(savePublicationSettings).toHaveBeenCalledWith('notes', { domain: null, tools: [] });
  });

  it.each([
    'nope is not a host name.',
    'nope is the publish domain or under it; a custom domain is a domain of your own.',
    "nope is the platform's own address.",
    'nope is the custom domain of another publication.',
  ])('shows the refusal "%s" under the domain, which takes the focus', async (message) => {
    const refusal = new ApiError(message, 400, undefined, undefined, {
      error: message,
      field: 'domain',
    });
    open({}, { client: { savePublicationSettings: () => Promise.reject(refusal) } });
    await opened();
    await user.type(await domainField(), 'nope');
    await user.click(saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    const field = await domainField();
    expect(field).toBeInvalid();
    expect(field).toHaveFocus();
    expect(field).toHaveValue('nope');
  });

  it('shows a refusal that names no setting at the foot of the fields', async () => {
    const away = new ApiError('the store is away', 503);
    open({}, { client: { savePublicationSettings: () => Promise.reject(away) } });
    await opened();
    await user.click(saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('the store is away');
    expect(await domainField()).toBeValid();
  });
});

describe('PublicationPage: unsaved settings and moves', () => {
  it('asks before it leaves unsaved settings, and leaves saved ones at once', async () => {
    const { navigate } = open();
    await opened();
    const back = screen.getByRole('link', { name: 'Back to publishing' });
    await user.click(back);
    expect(navigate).toHaveBeenCalledOnce();

    await user.type(await domainField(), 'docs.example.org');
    await user.click(back);
    expect(await screen.findByRole('dialog', { name: 'Discard unsaved changes?' })).toBeVisible();
    expect(navigate).toHaveBeenCalledOnce();
  });

  it('takes its unsaved settings along to its new name', async () => {
    const renamePublication = vi.fn<ApiClient['renamePublication']>((_name, { new_name: name }) =>
      Promise.resolve(publication({ name })),
    );
    const savePublicationSettings = vi.fn<ApiClient['savePublicationSettings']>(() =>
      Promise.resolve({ ...publication().settings, runs_as: 'u-alice' }),
    );
    const { navigate } = open({}, { client: { renamePublication, savePublicationSettings } });
    await opened();
    await user.type(await domainField(), 'docs.example.org');
    await user.click(screen.getByRole('button', { name: 'Rename…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename notes' });
    await user.type(await within(dialog).findByRole('textbox', { name: 'New name' }), 'journal');
    await user.click(within(dialog).getByRole('button', { name: 'Rename' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'journal' })).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(navigate).toHaveBeenCalledOnce();
    expect(await domainField()).toHaveValue('docs.example.org');
    await user.click(saveButton());
    expect(savePublicationSettings).toHaveBeenCalledWith(
      'journal',
      expect.objectContaining({ domain: 'docs.example.org' }),
    );
  });

  it('opens the share dialog', async () => {
    open(
      {},
      {
        client: {
          listPrincipals: () => Promise.resolve([]),
          getMyLimits: () =>
            Promise.resolve({ share_with_everyone: true } as Awaited<
              ReturnType<ApiClient['getMyLimits']>
            >),
        },
      },
    );
    await opened();
    await user.click(screen.getByRole('button', { name: 'Share…' }));
    expect(await screen.findByRole('dialog', { name: /notes/ })).toBeVisible();
  });

  it('leaves once its delete landed, its unsaved settings unasked', async () => {
    const { navigate, onDeleted } = open(
      {},
      { client: { deletePublication: (name) => Promise.resolve({ name }) } },
    );
    await opened();
    await user.type(await domainField(), 'docs.example.org');
    await user.click(screen.getByRole('button', { name: 'Delete…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete notes?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete publication' }));
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalledOnce();
    });
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledOnce();
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save settings' })).not.toBeInTheDocument();
  });

  it('says a delete refused after its dialog was closed on its line', async () => {
    const held = heldWrite();
    open({}, { client: { deletePublication: held.write } });
    await opened();
    await user.click(screen.getByRole('button', { name: 'Delete…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete notes?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete publication' }));
    await user.click(within(dialog).getByRole('button', { name: 'Keep it' }));
    await held.refuse(new ApiError('the store is away', 503));
    expect(
      await screen.findByText('Could not delete publication notes: the store is away'),
    ).toBeVisible();
  });
});
