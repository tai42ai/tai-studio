/**
 * Editing a tool's extension sets under the caller's grant: the edit is offered to a session that
 * reaches the write route, and a line stands in its place for one that only reads. A preset tool
 * has neither.
 */
import { apiRoutes, type PresetRecord } from '@tai42/api-client';
import { unheldLineEnds } from '@tai42/test-support';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders, scopedProjection } from './test-utils';
import { ToolExtensionsCard } from './ToolExtensionsCard';

const OUTSIDE = 'Editing extension sets is outside your access — they are shown read-only.';

function renderCard(
  method: 'GET' | 'POST',
  { combos = [['marka']], presets = [] as Partial<PresetRecord>[] } = {},
) {
  renderWithProviders(<ToolExtensionsCard tool="shout" lineEnds={unheldLineEnds} />, {
    client: {
      getToolExtensions: vi.fn().mockResolvedValue({ combos, available: [] }),
      listPresets: vi.fn().mockResolvedValue(presets),
    },
    projection: scopedProjection({
      routes: [{ path: apiRoutes.post_api_tools_name_extensions.path, methods: [method] }],
    }),
  });
}

describe('Edit extension sets', () => {
  it('a reader sees the sets and the line, with no edit', async () => {
    renderCard('GET');
    expect(await screen.findByText('marka')).toBeInTheDocument();
    expect(await screen.findByText(OUTSIDE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit extension sets' })).toBeNull();
  });

  it('a reader of a tool with no sets is not invited to add one', async () => {
    renderCard('GET', { combos: [] });
    expect(await screen.findByText('shout carries no extension sets.')).toBeInTheDocument();
    expect(await screen.findByText(OUTSIDE)).toBeInTheDocument();
  });

  it('a preset tool has neither the edit nor the line', async () => {
    renderCard('GET', { presets: [{ name: 'shout' }] });
    expect(await screen.findByText(/^manage shout on the presets page/)).toBeInTheDocument();
    expect(screen.queryByText(OUTSIDE)).toBeNull();
  });

  it('a session admitting the write route is offered the edit', async () => {
    renderCard('POST', { combos: [] });
    expect(await screen.findByRole('button', { name: 'Edit extension sets' })).toBeInTheDocument();
    expect(
      screen.getByText('shout carries no extension sets. Add one to compose a branch tool.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(OUTSIDE)).toBeNull();
  });
});
