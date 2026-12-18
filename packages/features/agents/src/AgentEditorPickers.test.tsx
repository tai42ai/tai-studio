/**
 * The agent editor's *Skills* and *Kind folders* pickers: their groups over the installed skills
 * and the caller's stored folders, the lines under the field for each read not loaded, the
 * field's readings, the chips and what a save sends for each, and the keyboard.
 */
import {
  type AgentTemplate,
  type AgentTemplateBody,
  ApiError,
  type InstalledSkill,
  type StoredFileRow,
} from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { refocusWindow } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AgentsPage } from './agents';
import {
  fullProjection,
  installedSkill,
  renderWithProviders,
  storedFile,
  stubClient,
  template,
} from './test-utils';

/** The two pickers' words; the folder group behaves alike in both. */
const PICKER_SECTIONS = [
  {
    title: 'Skills',
    member: 'skills',
    noun: 'skill',
    field: 'Add a skill',
    placeholder: 'Add an installed skill or a folder from your storage…',
    search: 'Search skills and folders',
    everyAdded: 'Every skill and folder is added',
    noItem: 'No installed skills and no folders in your storage',
    empty: 'No skills. Add an installed skill or a folder from your storage.',
  },
  {
    title: 'Kind folders',
    member: 'kind_folders',
    noun: 'kind folder',
    field: 'Add a folder',
    placeholder: 'Add a folder from your storage…',
    search: 'Search your folders',
    everyAdded: 'Every folder is added',
    noItem: 'No folders in your storage',
    empty: 'No kind folders. Add a folder from your storage.',
  },
] as const;

const SKILLS = PICKER_SECTIONS[0];

const asOwner = { projection: fullProjection() };

function files(...ids: string[]): () => Promise<{ resources: StoredFileRow[] }> {
  return () => Promise.resolve({ resources: ids.map(storedFile) });
}

function skills(...entries: InstalledSkill[]): () => Promise<InstalledSkill[]> {
  return () => Promise.resolve(entries);
}

const pending = <T,>(): Promise<T> => new Promise<T>(() => undefined);

async function region(title: string): Promise<HTMLElement> {
  return screen.findByRole('region', { name: title });
}

async function pickOption(label: string, option: string, scope: HTMLElement = document.body) {
  const user = userEvent.setup();
  await user.click(within(scope).getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

async function enabledSave(name: string): Promise<HTMLElement> {
  const save = await screen.findByRole('button', { name });
  await waitFor(() => {
    expect(save).toBeEnabled();
  });
  return save;
}

/** The lines under a picker's field: its loading lines and its failed reads' texts, in order. */
function readLines(section: HTMLElement): string[] {
  return [...section.querySelectorAll<HTMLElement>('p[role="status"], [role="alert"] p')].map(
    (line) => line.textContent,
  );
}

/** A saved template whose skills or kind folders are `folders`. */
function savedWith(member: 'skills' | 'kind_folders', folders: AgentTemplate['skills']) {
  return (name: string) => Promise.resolve(template({ name, [member]: folders }));
}

function savedSkill(item: string, pinned: string, name = item): AgentTemplate['skills'][number] {
  return {
    name,
    item,
    version: pinned,
    source: `.tai42-skills/${item}/${pinned}`,
    files: [`.tai42-skills/${item}/${pinned}/SKILL.md`],
  };
}

/**
 * A saved template with one stored folder chosen in `member`, one installed skill to add, and a
 * files read that fails until `recover` is called.
 */
function renderWithFailedFiles(member: 'skills' | 'kind_folders'): { recover: () => void } {
  let down = true;
  renderWithProviders(
    <AgentsPage search={{ agent: 'writer' }} />,
    stubClient({
      getAgent: savedWith(member, [
        { name: 'guide', item: null, source: 'docs/guide', version: null, files: null },
      ]),
      listSkills: skills(installedSkill()),
      listStorageResources: () =>
        down
          ? Promise.reject(new ApiError('storage offline', 503))
          : Promise.resolve({ resources: [storedFile('docs/README.md')] }),
    }),
    asOwner,
  );
  return {
    recover: () => {
      down = false;
    },
  };
}

describe.each(PICKER_SECTIONS)('the $title picker', (words) => {
  const { title, member, noun, field } = words;

  it("offers the stored folders less the installed skills' place under Your folders, adds one as a chip named by its last segment, and removes it", async () => {
    const createAgent = vi.fn((name: string, _body: AgentTemplateBody) =>
      Promise.resolve(template({ name })),
    );
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        createAgent,
        listStorageResources: files(
          'skills/review/SKILL.md',
          'skills/review/notes.md',
          'top.md',
          'docs/README.md',
          '.tai42-skills/helper/1.0.0/SKILL.md',
          '.tai42-skills/index.json',
        ),
      }),
    );
    const user = userEvent.setup();
    const section = await region(title);
    expect(await within(section).findByText(words.empty)).toBeInTheDocument();
    const add = within(section).getByRole('combobox', { name: field });
    await waitFor(() => {
      expect(add).toBeEnabled();
    });
    expect(add).toHaveTextContent(words.placeholder);
    await user.click(add);
    expect(screen.getByRole('combobox', { name: words.search })).toBeInTheDocument();
    const group = screen.getByRole('group', { name: 'Your folders' });
    expect(
      within(group)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['skills/review', 'docs']);
    expect(screen.getAllByRole('option')).toHaveLength(2);
    await user.click(screen.getByRole('option', { name: 'skills/review' }));
    const chip = within(screen.getByRole('list', { name: title })).getByRole('listitem');
    expect(chip).toHaveTextContent(/^reviewskills\/review$/);
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));
    await waitFor(() => {
      expect(createAgent.mock.calls[0]?.[1]).toMatchObject({
        [member]: [{ name: 'review', source: 'skills/review' }],
      });
    });
    await user.click(screen.getByRole('button', { name: `Remove ${noun} skills/review` }));
    expect(within(section).getByText(words.empty)).toBeInTheDocument();
  });

  it('is disabled with its placeholder and "Loading your folders…" under it while the files read loads', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({ listStorageResources: pending }),
    );
    const section = await region(title);
    await waitFor(() => {
      expect(readLines(section)).toEqual(['Loading your folders…']);
    });
    const add = within(section).getByRole('combobox', { name: field });
    expect(add).toHaveTextContent(words.placeholder);
    expect(add).toBeDisabled();
  });

  it('is disabled reading that there is nothing to add once every read loaded no item', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({ listStorageResources: files('top.md', '.tai42-skills/helper/1.0.0/SKILL.md') }),
    );
    const add = within(await region(title)).getByRole('combobox', { name: field });
    await waitFor(() => {
      expect(add).toHaveTextContent(words.noItem);
    });
    expect(add).toBeDisabled();
  });

  it('stays enabled reading that every item is added once none is left, its list "Nothing to choose."', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({ listStorageResources: files('docs/README.md') }),
    );
    const section = await region(title);
    const add = within(section).getByRole('combobox', { name: field });
    await waitFor(() => {
      expect(add).toBeEnabled();
    });
    await pickOption(field, 'docs', section);
    expect(add).toHaveTextContent(words.everyAdded);
    expect(add).toBeEnabled();
    await userEvent.setup().click(add);
    expect(await screen.findByText('Nothing to choose.')).toBeInTheDocument();
  });

  it("a failed files read shows the server's text with Retry under the field, the loading line while Retry reads, then the folders", async () => {
    let answer: () => Promise<{ resources: StoredFileRow[] }> = () =>
      Promise.reject(new ApiError('storage offline', 503));
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({ listStorageResources: () => answer() }),
    );
    const section = await region(title);
    await waitFor(() => {
      expect(readLines(section)).toEqual([
        'Your stored files could not be loaded: storage offline',
      ]);
    });
    const add = within(section).getByRole('combobox', { name: field });
    expect(add).toBeDisabled();
    expect(add).toHaveTextContent(words.placeholder);
    const retried = deferred<{ resources: StoredFileRow[] }>();
    answer = () => retried.promise;
    await userEvent.setup().click(within(section).getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(readLines(section)).toEqual(['Loading your folders…']);
    });
    retried.resolve({ resources: [storedFile('docs/README.md')] });
    await waitFor(() => {
      expect(add).toBeEnabled();
    });
    expect(readLines(section)).toEqual([]);
  });

  it(`two folders with one last segment are two chips with one name; a refusal naming ${member} sits under ${title}`, async () => {
    const message = `${noun} guide is named twice`;
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        listStorageResources: files('docs/guide/a.md', 'team/guide/b.md'),
        createAgent: () =>
          Promise.reject(
            new ApiError(message, 400, undefined, undefined, { error: message, field: member }),
          ),
      }),
    );
    const user = userEvent.setup();
    const section = await region(title);
    await waitFor(() => {
      expect(within(section).getByRole('combobox', { name: field })).toBeEnabled();
    });
    await pickOption(field, 'docs/guide', section);
    await pickOption(field, 'team/guide', section);
    const chips = within(screen.getByRole('list', { name: title })).getAllByRole('listitem');
    expect(chips.map((chip) => chip.textContent)).toEqual(['guidedocs/guide', 'guideteam/guide']);
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));
    const group = screen.getByRole('group', { name: title });
    await waitFor(() => {
      expect(group).toHaveAccessibleDescription(message);
    });
    expect(within(section).getByRole('combobox', { name: field })).toHaveFocus();
    expect(screen.getAllByRole('alert').map((alert) => alert.id)).toEqual([
      group.getAttribute('aria-describedby'),
    ]);
  });
});

/** The console's duplicate-key warnings React logged. */
function duplicateKeyWarnings(spy: { mock: { calls: unknown[][] } }): unknown[][] {
  return spy.mock.calls.filter((call) =>
    call.some((part) => typeof part === 'string' && part.includes('same key')),
  );
}

describe.each(PICKER_SECTIONS)('the $title chips', ({ title, member, noun }) => {
  it('keys two entries of one source apart, and removing one removes that one', async () => {
    const consoleError = vi.spyOn(console, 'error');
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: savedWith(member, [
          { name: 'guide', item: null, source: 'docs/guide', version: null, files: null },
          { name: 'manual', item: null, source: 'docs/guide', version: null, files: null },
        ]),
      }),
      asOwner,
    );
    const list = await screen.findByRole('list', { name: title });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((chip) => chip.textContent),
    ).toEqual(['guidedocs/guide', 'manualdocs/guide']);
    const [, second] = within(list).getAllByRole('button', { name: `Remove ${noun} docs/guide` });
    expect(second).toBeDefined();
    if (second !== undefined) await userEvent.setup().click(second);
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((chip) => chip.textContent),
    ).toEqual(['guidedocs/guide']);
    expect(duplicateKeyWarnings(consoleError)).toEqual([]);
    consoleError.mockRestore();
  });
});

describe('the Skills picker', () => {
  it("Tab reaches the chip's remove, the field, then the failed read's Retry, which Enter runs", async () => {
    const { recover } = renderWithFailedFiles('skills');
    const user = userEvent.setup();
    const section = await region('Skills');
    const retry = await within(section).findByRole('button', { name: 'Retry' });
    const add = within(section).getByRole('combobox', { name: SKILLS.field });
    await waitFor(() => {
      expect(add).toBeEnabled();
    });
    within(section).getByRole('button', { name: 'Remove skill docs/guide' }).focus();
    await user.tab();
    expect(add).toHaveFocus();
    await user.tab();
    expect(retry).toHaveFocus();
    recover();
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(readLines(section)).toEqual([]);
    });
  });

  it('offers the installed skills, then the folders, each group under its heading', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        listSkills: skills(installedSkill(), installedSkill({ name: 'linter', description: '' })),
        listStorageResources: files('docs/README.md'),
      }),
    );
    const add = within(await region('Skills')).getByRole('combobox', { name: SKILLS.field });
    await waitFor(() => {
      expect(add).toBeEnabled();
    });
    await userEvent.setup().click(add);
    const listbox = screen.getByRole('listbox');
    expect(
      within(listbox)
        .getAllByRole('group')
        .map((group) => group.querySelector('.tai-select-group-label')?.textContent),
    ).toEqual(['Installed skills', 'Your folders']);
    expect(
      within(screen.getByRole('group', { name: 'Installed skills' }))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['helper — Helps with the notes.', 'linter']);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'helper — Helps with the notes.',
      'linter',
      'docs',
    ]);
  });

  it('draws no heading for a group with no option left', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({ listSkills: skills(installedSkill()), listStorageResources: files('top.md') }),
    );
    const add = within(await region('Skills')).getByRole('combobox', { name: SKILLS.field });
    await waitFor(() => {
      expect(add).toBeEnabled();
    });
    await userEvent.setup().click(add);
    expect(screen.getByRole('group', { name: 'Installed skills' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Your folders' })).not.toBeInTheDocument();
  });

  it('adds an installed skill as a chip of its installed version, saved as {name: <item>, item}', async () => {
    const createAgent = vi.fn((name: string, _body: AgentTemplateBody) =>
      Promise.resolve(template({ name })),
    );
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({ createAgent, listSkills: skills(installedSkill({ version: '1.2.0' })) }),
    );
    const user = userEvent.setup();
    const section = await region('Skills');
    await waitFor(() => {
      expect(within(section).getByRole('combobox', { name: SKILLS.field })).toBeEnabled();
    });
    await pickOption(SKILLS.field, 'helper — Helps with the notes.', section);
    const chip = within(screen.getByRole('list', { name: 'Skills' })).getByRole('listitem');
    expect(chip).toHaveTextContent(/^helperinstalled · v1\.2\.0$/);
    expect(within(section).getByRole('combobox', { name: SKILLS.field })).toHaveTextContent(
      SKILLS.everyAdded,
    );
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));
    await waitFor(() => {
      expect(createAgent.mock.calls[0]?.[1]?.skills).toEqual([{ name: 'helper', item: 'helper' }]);
    });
    await user.click(screen.getByRole('button', { name: 'Remove skill helper' }));
    expect(within(section).getByText(SKILLS.empty)).toBeInTheDocument();
  });

  it('a skill chosen in this edit reads "installed · v<its chosen version> · no longer installed" once a re-read drops its item, and saves as {name, item}', async () => {
    let listed = [installedSkill({ version: '1.2.0' })];
    const listSkills = vi.fn(() => Promise.resolve(listed));
    const createAgent = vi.fn((name: string, _body: AgentTemplateBody) =>
      Promise.resolve(template({ name })),
    );
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({ createAgent, listSkills }),
    );
    const user = userEvent.setup();
    const section = await region('Skills');
    await waitFor(() => {
      expect(within(section).getByRole('combobox', { name: SKILLS.field })).toBeEnabled();
    });
    await pickOption(SKILLS.field, 'helper — Helps with the notes.', section);
    const list = screen.getByRole('list', { name: 'Skills' });
    expect(within(list).getByRole('listitem')).toHaveTextContent(/^helperinstalled · v1\.2\.0$/);
    listed = [];
    const reads = listSkills.mock.calls.length;
    refocusWindow();
    await waitFor(() => {
      expect(listSkills.mock.calls.length).toBeGreaterThan(reads);
    });
    await waitFor(() => {
      expect(within(list).getByRole('listitem')).toHaveTextContent(
        /^helperinstalled · v1\.2\.0 · no longer installed$/,
      );
    });
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));
    await waitFor(() => {
      expect(createAgent.mock.calls[0]?.[1]?.skills).toEqual([{ name: 'helper', item: 'helper' }]);
    });
  });

  it('an installed skill and a folder of one name are two chips with one name', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        listSkills: skills(installedSkill()),
        listStorageResources: files('team/helper/SKILL.md'),
      }),
    );
    const section = await region('Skills');
    await waitFor(() => {
      expect(within(section).getByRole('combobox', { name: SKILLS.field })).toBeEnabled();
    });
    await pickOption(SKILLS.field, 'helper — Helps with the notes.', section);
    await pickOption(SKILLS.field, 'team/helper', section);
    const chips = within(screen.getByRole('list', { name: 'Skills' })).getAllByRole('listitem');
    expect(chips.map((chip) => chip.textContent)).toEqual([
      'helperinstalled · v1.0.0',
      'helperteam/helper',
    ]);
  });

  it('says each read not loaded under the field, the installed skills first', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({ listSkills: pending, listStorageResources: pending }),
    );
    const section = await region('Skills');
    await waitFor(() => {
      expect(readLines(section)).toEqual(['Loading installed skills…', 'Loading your folders…']);
    });
    const add = within(section).getByRole('combobox', { name: SKILLS.field });
    expect(add).toBeDisabled();
    expect(add).toHaveTextContent(SKILLS.placeholder);
  });

  it('two failed reads each show their text with a Retry, the installed skills first', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        listSkills: () => Promise.reject(new ApiError('manifest unreadable', 500)),
        listStorageResources: () => Promise.reject(new ApiError('storage offline', 503)),
      }),
    );
    const section = await region('Skills');
    await waitFor(() => {
      expect(readLines(section)).toEqual([
        'Installed skills could not be loaded: manifest unreadable',
        'Your stored files could not be loaded: storage offline',
      ]);
    });
    expect(within(section).getAllByRole('button', { name: 'Retry' })).toHaveLength(2);
  });

  it("a failed installed skills read's Retry shows its loading line, then adds its group", async () => {
    let answer: () => Promise<InstalledSkill[]> = () =>
      Promise.reject(new ApiError('manifest unreadable', 500));
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({ listSkills: () => answer() }),
    );
    const section = await region('Skills');
    const retry = await within(section).findByRole('button', { name: 'Retry' });
    const add = within(section).getByRole('combobox', { name: SKILLS.field });
    expect(add).toBeDisabled();
    const retried = deferred<InstalledSkill[]>();
    answer = () => retried.promise;
    await userEvent.setup().click(retry);
    await waitFor(() => {
      expect(readLines(section)).toEqual(['Loading installed skills…']);
    });
    retried.resolve([installedSkill()]);
    await waitFor(() => {
      expect(add).toBeEnabled();
    });
    expect(readLines(section)).toEqual([]);
  });

  it('is enabled on one loaded group with an option while the other still loads', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({ listSkills: skills(installedSkill()), listStorageResources: pending }),
    );
    const section = await region('Skills');
    const add = within(section).getByRole('combobox', { name: SKILLS.field });
    await waitFor(() => {
      expect(add).toBeEnabled();
    });
    expect(add).toHaveTextContent(SKILLS.placeholder);
    expect(readLines(section)).toEqual(['Loading your folders…']);
  });

  it('a read that ends while the list is open adds its group, the highlight kept on its option', async () => {
    const installed = deferred<InstalledSkill[]>();
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        listSkills: () => installed.promise,
        listStorageResources: files('docs/README.md', 'team/notes/a.md'),
      }),
    );
    const user = userEvent.setup();
    const add = within(await region('Skills')).getByRole('combobox', { name: SKILLS.field });
    await waitFor(() => {
      expect(add).toBeEnabled();
    });
    await user.click(add);
    const search = screen.getByRole('combobox', { name: SKILLS.search });
    await user.keyboard('{ArrowDown}');
    const highlighted = (): string | null | undefined => {
      const id = search.getAttribute('aria-activedescendant');
      return id === null ? undefined : document.getElementById(id)?.textContent;
    };
    expect(highlighted()).toBe('team/notes');
    installed.resolve([installedSkill()]);
    await waitFor(() => {
      expect(screen.getByRole('group', { name: 'Installed skills' })).toBeInTheDocument();
    });
    expect(highlighted()).toBe('team/notes');
  });

  it('the keys search both groups, move through them in order, add with Enter and close with Esc', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        listSkills: skills(installedSkill(), installedSkill({ name: 'notes-linter' })),
        listStorageResources: files('team/notes/a.md', 'docs/README.md'),
      }),
    );
    const user = userEvent.setup();
    const section = await region('Skills');
    const add = within(section).getByRole('combobox', { name: SKILLS.field });
    await waitFor(() => {
      expect(add).toBeEnabled();
    });
    await user.click(add);
    await user.keyboard('notes');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'helper — Helps with the notes.',
      'notes-linter — Helps with the notes.',
      'team/notes',
    ]);
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    const chip = within(screen.getByRole('list', { name: 'Skills' })).getByRole('listitem');
    expect(chip).toHaveTextContent(/^notesteam\/notes$/);
    await user.click(add);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});

describe('a saved installed skill', () => {
  it.each([
    {
      state: 'whose pinned version is installed',
      listSkills: skills(installedSkill()),
      reading: 'installed · v1.0.0',
    },
    {
      state: 'whose installed version differs',
      listSkills: skills(installedSkill({ version: '1.2.0' })),
      reading: 'installed · v1.0.0 · saves as v1.2.0',
    },
    {
      state: 'no longer installed',
      listSkills: skills(),
      reading: 'installed · v1.0.0 · no longer installed',
    },
    {
      state: 'while the installed skills load',
      listSkills: pending,
      reading: 'installed · v1.0.0',
    },
  ])('$state reads "$reading"', async ({ listSkills, reading }) => {
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({ getAgent: savedWith('skills', [savedSkill('helper', '1.0.0')]), listSkills }),
      asOwner,
    );
    const list = await screen.findByRole('list', { name: 'Skills' });
    await waitFor(() => {
      expect(within(list).getByRole('listitem')).toHaveTextContent(`helper${reading}`);
    });
  });

  it('keeps its own name on its chip and re-saves unchanged as {name, item}', async () => {
    const saveAgentVersion = vi.fn((name: string, _body: AgentTemplateBody) =>
      Promise.resolve(template({ name, version: 3 })),
    );
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: savedWith('skills', [savedSkill('helper', '1.0.0', 'notes-helper')]),
        listSkills: skills(installedSkill({ version: '1.2.0' })),
        saveAgentVersion,
      }),
      asOwner,
    );
    const list = await screen.findByRole('list', { name: 'Skills' });
    await waitFor(() => {
      expect(within(list).getByRole('listitem')).toHaveTextContent(
        /^notes-helperinstalled · v1\.0\.0 · saves as v1\.2\.0$/,
      );
    });
    expect(screen.getByRole('button', { name: 'Remove skill helper' })).toBeInTheDocument();
    await userEvent.setup().click(await enabledSave('Save as v3'));
    await waitFor(() => {
      expect(saveAgentVersion).toHaveBeenCalledTimes(1);
    });
    expect(saveAgentVersion.mock.calls[0]?.[1]?.skills).toEqual([
      { name: 'notes-helper', item: 'helper' },
    ]);
  });

  it('keys two entries of one item apart, and removing one removes that one', async () => {
    const consoleError = vi.spyOn(console, 'error');
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: savedWith('skills', [
          savedSkill('helper', '1.0.0'),
          savedSkill('helper', '1.0.0', 'notes-helper'),
        ]),
        listSkills: skills(installedSkill()),
      }),
      asOwner,
    );
    const list = await screen.findByRole('list', { name: 'Skills' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((chip) => chip.textContent),
    ).toEqual(['helperinstalled · v1.0.0', 'notes-helperinstalled · v1.0.0']);
    const [first] = within(list).getAllByRole('button', { name: 'Remove skill helper' });
    expect(first).toBeDefined();
    if (first !== undefined) await userEvent.setup().click(first);
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((chip) => chip.textContent),
    ).toEqual(['notes-helperinstalled · v1.0.0']);
    expect(duplicateKeyWarnings(consoleError)).toEqual([]);
    consoleError.mockRestore();
  });

  it('is not offered again while it is chosen', async () => {
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: savedWith('skills', [savedSkill('helper', '1.0.0')]),
        listSkills: skills(installedSkill(), installedSkill({ name: 'linter' })),
      }),
      asOwner,
    );
    const add = within(await region('Skills')).getByRole('combobox', { name: SKILLS.field });
    await waitFor(() => {
      expect(add).toBeEnabled();
    });
    await userEvent.setup().click(add);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'linter — Helps with the notes.',
    ]);
  });
});

describe('the Kind folders picker', () => {
  it("Tab passes its disabled field, from the chip's remove to the failed read's Retry, which Space runs", async () => {
    const { recover } = renderWithFailedFiles('kind_folders');
    const user = userEvent.setup();
    const section = await region('Kind folders');
    const retry = await within(section).findByRole('button', { name: 'Retry' });
    const add = within(section).getByRole('combobox', { name: 'Add a folder' });
    expect(add).toBeDisabled();
    within(section).getByRole('button', { name: 'Remove kind folder docs/guide' }).focus();
    await user.tab();
    expect(retry).toHaveFocus();
    recover();
    await user.keyboard(' ');
    await waitFor(() => {
      expect(add).toBeEnabled();
    });
  });

  it('offers no installed skill', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        listSkills: skills(installedSkill()),
        listStorageResources: files('docs/README.md'),
      }),
    );
    const section = await region('Kind folders');
    const add = within(section).getByRole('combobox', { name: 'Add a folder' });
    await waitFor(() => {
      expect(add).toBeEnabled();
    });
    await userEvent.setup().click(add);
    expect(screen.queryByRole('group', { name: 'Installed skills' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['docs']);
  });
});
