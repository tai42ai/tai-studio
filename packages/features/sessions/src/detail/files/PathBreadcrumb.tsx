/** The way from the workspace to the open directory, each segment a link to its directory. */
import { ActionButton } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { pathSegments } from './workspace-path';

export interface PathBreadcrumbProps {
  readonly path: string;
  readonly onOpen: (path: string) => void;
}

export function PathBreadcrumb({ path, onOpen }: PathBreadcrumbProps): ReactNode {
  return (
    <nav className="tai-row" aria-label="Workspace path" style={{ overflowWrap: 'anywhere' }}>
      {pathSegments(path).map((segment) => (
        <span key={segment.path}>
          {segment.path === '' ? null : (
            <span aria-hidden="true" className="tai-muted">
              {'/ '}
            </span>
          )}
          <ActionButton
            type="button"
            className="tai-link tai-link-button tai-mono"
            style={{ textAlign: 'start', overflowWrap: 'anywhere' }}
            aria-current={segment.path === path ? 'page' : undefined}
            onClick={() => {
              onOpen(segment.path);
            }}
          >
            {segment.name}
          </ActionButton>
        </span>
      ))}
    </nav>
  );
}
