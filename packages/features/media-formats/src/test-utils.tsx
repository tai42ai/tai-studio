/** The Media formats screen's parts under the shell's providers, over a stub client. */
import {
  type ApiClient,
  apiRoutes,
  type ConversionPlace,
  type MediaConversion,
  type MediaFormat,
  type MeProjection,
} from '@tai42/api-client';
import {
  ApiProvider,
  AuthProvider,
  CapabilityProvider,
  FailedRefreshBoundary,
  ThemeProvider,
} from '@tai42/studio-sdk';
import { refusalReaders } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';

export const PDF = 'application/pdf';
export const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const CSV = 'text/csv';
export const TEXT = 'text/plain';
export const PNG = 'image/png';
export const MP3 = 'audio/mpeg';
export const MP4 = 'video/mp4';

/** The formats every render serves unless its client stubs its own. */
export const FORMATS: readonly MediaFormat[] = [
  { format: CSV, label: 'CSV', kind: 'document' },
  { format: PDF, label: 'PDF', kind: 'document' },
  { format: TEXT, label: 'Text', kind: 'document' },
  { format: WORD, label: 'Word', kind: 'document' },
  { format: PNG, label: 'PNG image', kind: 'image' },
  { format: MP3, label: 'MP3 audio', kind: 'audio' },
  { format: MP4, label: 'MP4 video', kind: 'video' },
];

/** The default for everyone of PDF to Text, its tool loaded and in reach. */
export function conversion(overrides: Partial<MediaConversion> = {}): MediaConversion {
  return {
    owner: null,
    from_format: PDF,
    to_format: TEXT,
    tool: 'document_link_to_text',
    file_argument: 'url',
    is_default: true,
    declared_by: 'platform',
    declared_at: '2026-12-01T10:00:00Z',
    loaded: true,
    in_reach: true,
    ...overrides,
  };
}

/** The same in the list of Alice, the reader every part is rendered for. */
export const ownConversion = (overrides: Partial<MediaConversion> = {}): MediaConversion =>
  conversion({ owner: 'u-alice', declared_by: 'u-alice', tool: 'acme_ocr', ...overrides });

/** A route of Alice's to a tool, with no line. */
export function place(overrides: Partial<ConversionPlace> = {}): ConversionPlace {
  return {
    kind: 'routes',
    name: 'alerts',
    owner: 'u-alice',
    owner_display_name: 'Alice',
    conversions: [],
    editable: true,
    target: 'tool',
    ...overrides,
  };
}

/** A reader who is no administrator: the reads, their own list and the places' lines. */
export const MEMBER: MeProjection = {
  access_control_enabled: true,
  user_id: 'u-alice',
  owner_user_id: null,
  principal: null,
  admin: false,
  public_resource_id: 'public',
  scopes: [],
  routes: [
    apiRoutes.get_api_media_formats,
    apiRoutes.get_api_media_formats_conversions,
    apiRoutes.get_api_media_formats_places,
    apiRoutes.post_api_media_formats_my_conversions,
    apiRoutes.put_api_media_formats_my_conversions_from_format_to_format_default,
    apiRoutes.delete_api_media_formats_my_conversions_from_format_to_format_tool,
    apiRoutes.put_api_media_formats_places_kind_name,
  ].map(({ path, method }) => ({ path, methods: [method] })),
  route_patterns: [],
  sub_mcp: [],
  tools: [],
  mintable: false,
};

export const ADMIN: MeProjection = { ...MEMBER, admin: true };

export interface RenderWithProvidersResult extends RenderResult {
  readonly queryClient: QueryClient;
}

/** Renders `ui` for an administrator, or for `projection`; `client` overrides the served reads. */
export function renderWithProviders(
  ui: ReactElement,
  {
    client = {},
    projection = ADMIN,
  }: { readonly client?: Partial<ApiClient>; readonly projection?: MeProjection } = {},
): RenderWithProvidersResult {
  globalThis.sessionStorage.setItem('tai-studio.apiKey', 'sk-test');
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const api = {
    ...refusalReaders,
    getMe: () => Promise.resolve(projection),
    listMediaFormats: () => Promise.resolve({ items: [...FORMATS] }),
    listMediaConversions: () => Promise.resolve({ items: [] }),
    listConversionPlaces: () => Promise.resolve({ items: [] }),
    ...client,
  } as unknown as ApiClient;
  const wrapper = ({ children }: { readonly children: ReactNode }): ReactElement => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ApiProvider value={api}>
          <CapabilityProvider>
            <ThemeProvider>
              <FailedRefreshBoundary noun="media formats">{children}</FailedRefreshBoundary>
            </ThemeProvider>
          </CapabilityProvider>
        </ApiProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
  return Object.assign(render(ui, { wrapper }), { queryClient });
}

export { pickOption } from '@tai42/test-support';
