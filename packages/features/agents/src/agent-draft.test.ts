import { describe, expect, it } from 'vitest';

import { agentBody, draftChanged, newAgentDraft, sameTools, templateDraft } from './agent-draft';
import { kindSettingsSchema } from './AgentKindSettingsSection';
import { defaults, kind, template } from './test-utils';

const imaged = kind({
  capabilities: { custom_image: true, images: false, structured_output: false },
});

describe('the agent draft', () => {
  it('opens a new agent on the default agent file and the default tools, following them', () => {
    const draft = newAgentDraft(defaults());
    expect(draft.instructions).toBe(defaults().instructions);
    expect(draft.tools).toEqual(['docs_search']);
    expect(draft.defaultTools).toEqual(['docs_search']);
    expect(draft.sandboxProfile).toBeNull();
  });

  it('opens a template that stores no tools on the default it follows, and a pinning one on its own', () => {
    const following = templateDraft(template({ tools: null }), defaults());
    expect(following.tools).toEqual(['docs_search']);
    expect(following.defaultTools).toEqual(['docs_search']);
    const pinning = templateDraft(template({ tools: ['a'] }), defaults());
    expect(pinning.tools).toEqual(['a']);
    expect(pinning.defaultTools).toBeNull();
  });

  it.each([
    { member: 'skills', field: 'skills' },
    { member: 'kind_folders', field: 'kindFolders' },
  ] as const)(
    "holds each of $member's folders less the files its version pinned, and saves it as {name, source}",
    ({ member, field }) => {
      const draft = templateDraft(
        template({
          [member]: [
            {
              name: 'review',
              item: null,
              source: 'skills/review',
              version: null,
              files: ['skills/review/SKILL.md'],
            },
          ],
        }),
        defaults(),
      );
      expect(draft[field]).toEqual([{ name: 'review', source: 'skills/review' }]);
      expect(agentBody(draft, { kind: kind() })[member]).toEqual([
        { name: 'review', source: 'skills/review' },
      ]);
    },
  );

  it('holds an installed skill by its item and pinned version, and saves it as {name, item}', () => {
    const draft = templateDraft(
      template({
        skills: [
          {
            name: 'helper',
            item: 'helper',
            version: '1.0.0',
            source: '.tai42-skills/helper/1.0.0',
            files: ['.tai42-skills/helper/1.0.0/SKILL.md'],
          },
        ],
      }),
      defaults(),
    );
    expect(draft.skills).toEqual([
      { name: 'helper', item: 'helper', version: '1.0.0', pinned: true },
    ]);
    expect(agentBody(draft, { kind: kind() }).skills).toEqual([{ name: 'helper', item: 'helper' }]);
  });

  it('saves an installed skill chosen in this edit as {name, item}', () => {
    const draft = {
      ...newAgentDraft(defaults()),
      skills: [{ name: 'helper', item: 'helper', version: '1.0.0', pinned: false }],
    };
    expect(agentBody(draft, { kind: kind() }).skills).toEqual([{ name: 'helper', item: 'helper' }]);
  });

  it.each([
    {
      case: 'a skill naming neither an item nor a source',
      member: 'skills',
      folder: { name: 'guide', item: null, source: null, version: null, files: null },
      message: "The template's skill guide names neither an item nor a source.",
    },
    {
      case: 'an installed skill naming no pinned version',
      member: 'skills',
      folder: { name: 'helper', item: 'helper', source: null, version: null, files: null },
      message: "The template's skill helper names no pinned version.",
    },
    {
      case: 'a kind folder naming no source',
      member: 'kind_folders',
      folder: { name: 'guide', item: null, source: null, version: null, files: null },
      message: "The template's kind folder guide names no source.",
    },
  ] as const)('refuses $case', ({ member, folder, message }) => {
    expect(() => templateDraft(template({ [member]: [folder] }), defaults())).toThrow(message);
  });

  it('opens a new agent on no kind folders and saves none', () => {
    const draft = newAgentDraft(defaults());
    expect(draft.kindFolders).toEqual([]);
    expect(agentBody(draft, { kind: kind() }).kind_folders).toEqual([]);
  });

  it('sends kind_settings back as held, whatever the kind declares', () => {
    const stored = {
      docs: { name: 'guide', source: 'docs/guide', files: ['docs/guide/a.md'] },
      model: 'large',
    };
    const draft = templateDraft(template({ kind_settings: stored }), defaults());
    const settingsKind = kind({
      kind_settings_schema: { type: 'object', properties: { model: { type: 'string' } } },
    });
    for (const context of [{ kind: undefined }, { kind: kind() }, { kind: settingsKind }]) {
      expect(agentBody(draft, context).kind_settings).toEqual(stored);
    }
  });

  it('sends the conversion lines it loaded back as held, beside an edit of another field', () => {
    const lines = [
      { from_format: 'application/pdf', to_format: 'text/plain' },
      { from_format: 'audio/mpeg', to_format: 'text/plain' },
    ];
    const draft = templateDraft(template({ conversions: lines }), defaults());
    expect(agentBody({ ...draft, instructions: 'Be brief.' }, { kind: kind() })).toMatchObject({
      instructions: 'Be brief.',
      conversions: lines,
    });
  });

  it('sends no conversion lines for a new agent', () => {
    const draft = newAgentDraft(defaults());
    expect(agentBody(draft, { kind: kind() })).not.toHaveProperty('conversions');
  });

  it.each([null, 'small'])('sends the sandbox profile %j back as held', (stored) => {
    const draft = templateDraft(template({ sandbox_profile: stored }), defaults());
    expect(draft.sandboxProfile).toBe(stored);
    expect(agentBody(draft, { kind: kind() }).sandbox_profile).toBe(stored);
  });

  it.each([
    { stored: null, held: '' },
    { stored: 600, held: '600' },
  ])('holds a retention of $stored as typed text and sends it back', ({ stored, held }) => {
    const draft = templateDraft(template({ retention_seconds: stored }), defaults());
    expect(draft.retentionSeconds).toBe(held);
    expect(agentBody(draft, { kind: kind() }).retention_seconds).toBe(stored);
  });

  it('opens a new agent on no retention of its own', () => {
    const draft = newAgentDraft(defaults());
    expect(agentBody(draft, { kind: kind() }).retention_seconds).toBeNull();
  });

  it('stores no tools while they are the default the draft follows', () => {
    const draft = newAgentDraft(defaults());
    const context = { kind: kind() };
    expect(agentBody(draft, context).tools).toBeNull();
    expect(agentBody({ ...draft, tools: ['docs_search', 'x_*'] }, context).tools).toEqual([
      'docs_search',
      'x_*',
    ]);
    // An agent that pins the default's own list keeps its pin.
    const pinned = templateDraft(template({ tools: ['docs_search'] }), defaults());
    expect(agentBody(pinned, context).tools).toEqual(['docs_search']);
  });

  it('sends the image only for a kind that allows one, and no packages when none is listed', () => {
    const draft = { ...newAgentDraft(defaults()), image: ' ghcr.io/acme/base:1 ' };
    expect(agentBody(draft, { kind: kind() }).environment).toEqual({
      image: null,
      packages: null,
    });
    expect(
      agentBody({ ...draft, packages: { apt: ['git'], pip: [], npm: [] } }, { kind: imaged })
        .environment,
    ).toEqual({ image: 'ghcr.io/acme/base:1', packages: { apt: ['git'], pip: [], npm: [] } });
  });

  it('compares tools by value', () => {
    expect(sameTools('all-readable', 'all-readable')).toBe(true);
    expect(sameTools(['a'], 'all-readable')).toBe(false);
    expect(sameTools(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(sameTools(['a', 'b'], ['b', 'a'])).toBe(false);
  });

  it('is changed once any field differs from the draft it opened on', () => {
    const draft = newAgentDraft(defaults());
    expect(draftChanged(draft, draft)).toBe(false);
    expect(draftChanged({ ...draft, keepRunning: true }, draft)).toBe(true);
  });
});

describe('the editor helpers', () => {
  it('a kind settings schema with no property gives no section', () => {
    expect(kindSettingsSchema(kind({ kind_settings_schema: {} }))).toBeNull();
    expect(
      kindSettingsSchema(kind({ kind_settings_schema: { type: 'object', properties: {} } })),
    ).toBeNull();
    expect(
      kindSettingsSchema(
        kind({
          kind_settings_schema: { type: 'object', properties: { model: { type: 'string' } } },
        }),
      ),
    ).not.toBeNull();
    expect(kindSettingsSchema(undefined)).toBeNull();
  });
});
