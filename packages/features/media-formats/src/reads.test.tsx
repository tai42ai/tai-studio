import { agentTemplateKey, conversationRoutesKey, useApi } from '@tai42/studio-sdk';
import { QueryClient, useQuery } from '@tanstack/react-query';
import { act, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  conversionPlacesQuery,
  conversionsQuery,
  mediaFormatsQuery,
  readAgainAfterConversionWrite,
  readAgainAfterLinesWrite,
} from './reads';
import { conversion, FORMATS, place, renderWithProviders } from './test-utils';

function Counts(): ReactNode {
  const api = useApi();
  const formats = useQuery(mediaFormatsQuery(api));
  const conversions = useQuery(conversionsQuery(api));
  const places = useQuery(conversionPlacesQuery(api));
  const counts = [formats, conversions, places].map(({ data }) => data?.length ?? 'waiting');
  return <p>{counts.join(', ')}</p>;
}

describe('the three reads', () => {
  it('give the rows, and a changed list reads the conversions and the places again', async () => {
    const listMediaFormats = vi.fn(() => Promise.resolve({ items: [...FORMATS] }));
    const listMediaConversions = vi
      .fn(() => Promise.resolve({ items: [conversion(), conversion({ tool: 'acme_ocr' })] }))
      .mockResolvedValueOnce({ items: [conversion()] });
    const listConversionPlaces = vi
      .fn(() => Promise.resolve({ items: [place(), place({ name: 'status' })] }))
      .mockResolvedValueOnce({ items: [place()] });
    const { queryClient } = renderWithProviders(<Counts />, {
      client: { listMediaFormats, listMediaConversions, listConversionPlaces },
    });
    expect(await screen.findByText(`${String(FORMATS.length)}, 1, 1`)).toBeVisible();

    await act(() => readAgainAfterConversionWrite(queryClient));

    expect(await screen.findByText(`${String(FORMATS.length)}, 2, 2`)).toBeVisible();
    expect(listMediaFormats).toHaveBeenCalledTimes(1);
  });
});

describe('a save of the lines of a place', () => {
  const copies = [conversationRoutesKey, agentTemplateKey('writer'), agentTemplateKey('helper')];

  it.each([
    {
      kind: 'routes',
      name: 'alerts',
      left: [agentTemplateKey('writer'), agentTemplateKey('helper')],
    },
    { kind: 'agents', name: 'writer', left: [conversationRoutesKey, agentTemplateKey('helper')] },
    { kind: 'presets', name: 'digest', left: copies },
  ])('drops the copy a form of $kind would open on, and no other', async ({ kind, name, left }) => {
    const queryClient = new QueryClient();
    for (const key of copies) queryClient.setQueryData(key, 'the copy read before');

    await readAgainAfterLinesWrite(queryClient, { kind, name });

    expect(copies.filter((key) => queryClient.getQueryData(key) !== undefined)).toEqual(left);
  });
});
