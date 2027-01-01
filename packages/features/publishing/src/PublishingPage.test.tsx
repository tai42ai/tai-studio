/** The Publishing screen: its header, its tabs, and the publication the address names. */
import { type ApiClient, ApiError, type SettingsSchema } from '@tai42/api-client';
import {
  type NavigateOptions,
  NavigationProvider,
  type RouteSearch,
  useResolvePath,
} from '@tai42/studio-sdk';
import { heldWrite } from '@tai42/test-support';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { PublishingPage } from './PublishingPage';
import {
  EDITOR,
  publication,
  publicationEntry,
  publishingFacts,
  renderWithProviders,
} from './test-utils';

type Search = RouteSearch<'publishing'>;

const user = userEvent.setup({ delay: null });

/** The settings, as far as the Domain tab reads them: the domain, not set. */
const DOMAIN_UNSET = {
  groups: [
    {
      fields: [{ env_var: 'TAI_PUBLICATIONS_DOMAIN', value: null, value_source: 'field_default' }],
    },
  ],
} as unknown as SettingsSchema;

/** The page under an address that follows its moves, each told to `moved`. */
function Host({
  opensOn,
  moved,
}: {
  readonly opensOn: Search;
  readonly moved: (search: Search, options?: NavigateOptions) => void;
}): ReactNode {
  const [search, setSearch] = useState(opensOn);
  const resolvePath = useResolvePath();
  return (
    <NavigationProvider
      value={{
        resolvePath,
        navigatePlugin: vi.fn(),
        resolvePluginPath: () => '/x',
        navigate: (_token, next = {}, options) => {
          moved(next as Search, options);
          setSearch(next as Search);
        },
      }}
    >
      <PublishingPage search={search} />
    </NavigationProvider>
  );
}

function open(
  opensOn: Search = {},
  { client = {}, admin = false }: { client?: Partial<ApiClient>; admin?: boolean } = {},
) {
  const moved = vi.fn();
  renderWithProviders(<Host opensOn={opensOn} moved={moved} />, {
    projection: { ...EDITOR, admin },
    client: {
      listPublications: () => Promise.resolve({ items: [publicationEntry()] }),
      getPublishing: () => Promise.resolve(publishingFacts()),
      getPublication: (name) => Promise.resolve(publication({ name })),
      listPublicationVersions: () => Promise.resolve([]),
      listTools: () => Promise.resolve([]),
      listTokensPayload: () => Promise.resolve([]),
      getSettingsSchema: () => Promise.resolve(DOMAIN_UNSET),
      getConfigMode: () => Promise.resolve({ config_mode: 'managed', read_only: false }),
      ...client,
    },
  });
  return { moved };
}

/** Opens the delete's confirm from `button` and confirms it. */
async function confirmDelete(button: HTMLElement) {
  await user.click(button);
  const confirm = within(await screen.findByRole('dialog', { name: 'Delete notes?' }));
  await user.click(confirm.getByRole('button', { name: 'Delete publication' }));
  return confirm;
}

const ADDRESS_LINE = 'Every publication stands at <name>.example.com.';
const tab = (name: string) => screen.findByRole('tab', { name });
const rowLink = () => screen.findByRole('link', { name: 'Open publication notes' });

describe('PublishingPage: its header', () => {
  it('says where publications stand once the domain is read', async () => {
    open();
    expect(screen.getByRole('heading', { level: 1, name: 'Publishing' })).toBeVisible();
    expect(screen.getByText('Doors')).toBeVisible();
    expect(await screen.findByText(ADDRESS_LINE)).toBeVisible();
  });

  it('stands with its eyebrow and title alone while publishing is off', async () => {
    const text = 'publishing requires TAI_PUBLIC_BASE_URL to be set';
    const off = () => Promise.reject(new ApiError(text, 501, 'publishing-not-configured'));
    open({}, { client: { listPublications: off, getPublishing: off } });
    expect(await screen.findByText(text)).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Publishing' })).toBeVisible();
    expect(screen.queryByText(/^Every publication stands at/)).toBeNull();
  });
});

describe('PublishingPage: its tabs', () => {
  it('opens on Published where the address names no tab', async () => {
    open();
    expect(await tab('Published')).toHaveAttribute('aria-selected', 'true');
    expect(await rowLink()).toBeVisible();
  });

  it('opens on the tab the address names', async () => {
    open({ tab: 'domain' });
    expect(await tab('Domain')).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('heading', { name: 'Publish domain' })).toBeVisible();
  });

  it('leaves the filters of Published behind on a switch, and names it by no member', async () => {
    const { moved } = open({ q: 'no', kind: 'files' });
    await user.click(await tab('Domain'));
    expect(moved).toHaveBeenLastCalledWith({ tab: 'domain' }, undefined);
    await user.click(await tab('Published'));
    expect(moved).toHaveBeenLastCalledWith({}, undefined);
  });

  it('asks before a switch that would drop an edited domain', async () => {
    const { moved } = open({ tab: 'domain' }, { admin: true });
    await user.type(await screen.findByRole('textbox', { name: 'Publish domain' }), 'pages');
    await user.click(await tab('Published'));
    expect(await screen.findByRole('dialog', { name: 'Discard unsaved changes?' })).toBeVisible();
    expect(moved).not.toHaveBeenCalled();
  });
});

describe('PublishingPage: a publication', () => {
  it('opens in place of the tabs, the focus on its title, and gives it back to its row', async () => {
    const { moved } = open({ q: 'no' });
    await user.click(await rowLink());
    const title = await screen.findByRole('heading', { level: 1, name: 'notes' });
    expect(title).toHaveFocus();
    expect(screen.queryByRole('tablist')).toBeNull();

    await user.click(screen.getByRole('link', { name: 'Back to publishing' }));
    expect(moved.mock.lastCall?.[0]).toEqual({ q: 'no' });
    expect(await rowLink()).toHaveFocus();
  });

  it('takes the place of its old address after a rename', async () => {
    const { moved } = open(
      { publication: 'notes', q: 'no' },
      { client: { renamePublication: () => Promise.resolve(publication({ name: 'memos' })) } },
    );
    await user.click(await screen.findByRole('button', { name: 'Rename…' }));
    const dialog = within(await screen.findByRole('dialog'));
    const newName = await dialog.findByRole('textbox', { name: 'New name' });
    await user.clear(newName);
    await user.type(newName, 'memos{Enter}');
    expect(await screen.findByRole('heading', { level: 1, name: 'memos' })).toBeVisible();
    expect(moved).toHaveBeenLastCalledWith({ publication: 'memos', q: 'no' }, { replace: true });
  });

  it('leaves for the list once deleted', async () => {
    const { moved } = open(
      { publication: 'notes' },
      { client: { deletePublication: () => Promise.resolve({ name: 'notes' }) } },
    );
    await confirmDelete(await screen.findByRole('button', { name: 'Delete…' }));
    expect(await tab('Published')).toBeVisible();
    expect(moved).toHaveBeenLastCalledWith({}, { replace: true });
  });

  it('says a refusal that comes once the person went back on the view they are on', async () => {
    const held = heldWrite();
    open({ publication: 'notes' }, { client: { deletePublication: held.write } });
    const confirm = await confirmDelete(await screen.findByRole('button', { name: 'Delete…' }));
    await user.click(confirm.getByRole('button', { name: 'Keep it' }));
    await user.click(screen.getByRole('link', { name: 'Back to publishing' }));
    await rowLink();
    await held.refuse(new ApiError('the store is away', 503));
    expect(
      await screen.findByText('Could not delete publication notes: the store is away'),
    ).toBeVisible();
  });
});
