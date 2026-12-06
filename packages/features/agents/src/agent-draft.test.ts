import { describe, expect, it } from 'vitest';

import { agentBody, draftChanged, newAgentDraft, sameTools, templateDraft } from './agent-draft';
import { kindSettingsSchema } from './AgentKindSettingsSection';
import { networkOptions } from './AgentNetworkSection';
import { skillOfFile } from './AgentSkillsSection';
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
    expect(draft.network).toBeNull();
  });

  it('opens a template that stores no tools on the default it follows, and a pinning one on its own', () => {
    const following = templateDraft(template({ tools: null }), defaults());
    expect(following.tools).toEqual(['docs_search']);
    expect(following.defaultTools).toEqual(['docs_search']);
    const pinning = templateDraft(template({ tools: ['a'] }), defaults());
    expect(pinning.tools).toEqual(['a']);
    expect(pinning.defaultTools).toBeNull();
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

  it('the network options stop at the ceiling, and keep a stored tier above it marked', () => {
    expect(networkOptions('egress', null).map((option) => option.label)).toEqual([
      'Not set',
      'none',
      'internal',
      'egress (deployment ceiling)',
    ]);
    expect(networkOptions('none', 'egress').map((option) => option.label)).toEqual([
      'Not set',
      'none (deployment ceiling)',
      'egress (above the deployment ceiling)',
    ]);
  });

  it("a skill takes its file's last path segment as its name", () => {
    expect(skillOfFile('skills/review.md')).toEqual({
      name: 'review.md',
      source: 'skills/review.md',
    });
    expect(skillOfFile('top.md')).toEqual({ name: 'top.md', source: 'top.md' });
  });
});
