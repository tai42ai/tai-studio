/** A rail panel of a session's facts: a titled card over a list of rows, label then value. */
import { Card, errorMessage, ErrorState, Stack } from '@tai42/studio-sdk';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

export function PanelCard({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <Card>
      <Stack gap={3}>
        <h2 className="tai-label" style={{ margin: 0 }}>
          {title}
        </h2>
        <dl
          style={{
            display: 'grid',
            gridTemplateColumns: 'auto minmax(0, 1fr)',
            gap: 'var(--tai-space-2) var(--tai-space-4)',
            margin: 0,
          }}
        >
          {children}
        </dl>
      </Stack>
    </Card>
  );
}

export function PanelRow({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <>
      <dt style={{ color: 'var(--tai-color-text-muted)' }}>{label}</dt>
      <dd style={{ margin: 0, overflowWrap: 'anywhere' }}>{children}</dd>
    </>
  );
}

/** The server's text and "Retry" where the read a row rests on failed its opening; else nothing. */
export function OpeningFailure({ read }: { readonly read: UseQueryResult }): ReactNode {
  if (!read.isLoadingError) return null;
  return <ErrorState message={errorMessage(read.error)} onRetry={() => void read.refetch()} />;
}
