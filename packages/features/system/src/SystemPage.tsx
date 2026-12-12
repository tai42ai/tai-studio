/**
 * The `/system` feature page: operational health, the execution backend identity and
 * worker fleet, and the pluggable-kind status table. Each surface renders its own
 * state machine (loading → Skeleton, error → loud ErrorState, empty → EmptyState), so
 * a failed request is never a silent empty render; a failed re-read keeps the surface and
 * is said on the page's one line.
 */
import { FailedRefreshBoundary, PageHeader, type PageProps, Stack } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { BackendFleet } from './BackendFleet';
import { HealthCard } from './HealthCard';
import { KindsCard } from './KindsCard';

/**
 * The `system` route carries no search parameters, so the component declares the
 * shell's `PageProps<'system'>` contract for its call site but reads nothing from it.
 */
export const SystemPage: (props: PageProps<'system'>) => ReactNode = () => (
  <Stack gap={6}>
    <PageHeader eyebrow="Administration" title="System" />
    <FailedRefreshBoundary noun="system">
      <HealthCard />
      <BackendFleet />
      <KindsCard />
    </FailedRefreshBoundary>
  </Stack>
);
