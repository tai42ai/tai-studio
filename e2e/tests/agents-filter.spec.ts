/**
 * The Agents screen's filter, against the LIVE boot skeleton with the agents list and the
 * tool-metadata overlay served through `page.route`. Two agent templates are listed; only
 * one carries an overlay tag.
 *
 * Legs: the search box narrows the list by name and commits `?q=` on Enter; a tag
 * chip narrows it to the tagged agent and writes `?tags=`; and a reload keeps both.
 */
import { expect, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { seedCredential } from './helpers';
import { stubRead } from './session-stubs';

/** Two agent templates, told apart by their names. */
const AGENTS = [
  {
    name: 'status-agent',
    kind: 'claude-code',
    version: 1,
    owner: 'studio-e2e',
    visibility: 'private',
    shared_with: null,
    enabled: true,
  },
  {
    name: 'relay-agent',
    kind: 'claude-code',
    version: 2,
    owner: 'studio-e2e',
    visibility: 'private',
    shared_with: null,
    enabled: true,
  },
] as const;

const TAG = 'relay';

/** Serve the agents list and an overlay tagging the second agent. */
async function stubAgentsScreen(page: Page): Promise<void> {
  await seedCredential(page);
  await stubRead(page, '/api/agents', { data: { items: AGENTS, total: AGENTS.length } });
  await stubRead(page, '/api/tool-meta', {
    data: {
      folders: [],
      meta: [
        {
          tool_name: AGENTS[1].name,
          folder_id: null,
          tags: [TAG],
          display_name: null,
          hidden: null,
          badges: [],
        },
      ],
    },
  });
}

/** The URL's search parameter `key`, as the address bar holds it. */
function searchParam(page: Page, key: string): () => string | null {
  return () => new URL(page.url()).searchParams.get(key);
}

/** The name cell of the listed agent `name`. */
function agentCell(page: Page, name: string) {
  return page.locator(`[data-testid="agent-name"][data-agent="${name}"]`);
}

test.describe('', { tag: needs() }, () => {
  test('the search box and a tag chip narrow the agents, write the URL, and survive a reload', async ({
    page,
  }) => {
    await stubAgentsScreen(page);
    await page.goto('/agents');
    const [status, relay] = AGENTS;
    await expect(agentCell(page, status.name)).toBeVisible();
    await expect(agentCell(page, relay.name)).toBeVisible();

    const search = page.getByRole('textbox', { name: 'Filter agents' });
    await search.fill('status');
    await search.press('Enter');
    await expect.poll(searchParam(page, 'q')).toBe('status');
    await expect(agentCell(page, status.name)).toBeVisible();
    await expect(agentCell(page, relay.name)).toHaveCount(0);

    await search.fill('');
    await search.press('Enter');
    await expect(agentCell(page, status.name)).toBeVisible();
    const chip = page
      .getByRole('group', { name: 'Filter agents by tag' })
      .getByRole('button', { name: `${TAG} (1)`, exact: true });
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(searchParam(page, 'tags')).toBe(JSON.stringify([TAG]));
    await expect(agentCell(page, relay.name)).toBeVisible();
    await expect(agentCell(page, status.name)).toHaveCount(0);

    await search.fill('relay');
    await search.press('Enter');
    await expect.poll(searchParam(page, 'q')).toBe('relay');
    await page.reload();
    await expect(page.getByRole('textbox', { name: 'Filter agents' })).toHaveValue('relay');
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await expect(agentCell(page, relay.name)).toBeVisible();
    await expect(agentCell(page, status.name)).toHaveCount(0);
  });
});
