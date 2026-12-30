/** What the list and a connector's page say of it alike: its source, its tools' prefix, its marks, its first act. */
import type { ListedConnector } from '@tai42/api-client';
import { Badge } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { ConnectionWords } from './connection-words';
import { isCustom, type PrimaryAct } from './services';

/** Where a connector comes from, as its row and its page say it. */
export function sourceLineOf({ source }: ListedConnector): string {
  if (source.kind === 'marketplace') return `Marketplace · ${source.plugin}`;
  return 'mine' in source && source.mine
    ? 'Custom · yours'
    : `Custom · ${source.owner_display_name}`;
}

/** The act that makes one more connection of a connector that takes many. */
export const CONNECT_ANOTHER = 'Connect another';

/** What a connector's first act reads; `null` where its page is what is left to do. */
export function primaryLabelOf(act: PrimaryAct, words: ConnectionWords): string | null {
  switch (act) {
    case 'connect':
      return words.connect.act;
    case 'reconnect':
      return words.reconnect.act;
    case 'another':
      return CONNECT_ANOTHER;
    case 'manage':
    case 'details':
      return null;
  }
}

/** What the names of a custom connector's tools begin with; nothing for a plugin's. */
export function ToolsPrefix({ connector }: { readonly connector: ListedConnector }): ReactNode {
  return connector.source.kind === 'custom' ? (
    <span className="tai-mono">{`Tools: ${connector.name}__…`}</span>
  ) : null;
}

/** What marks a connector out: one a person made, and its maker's own that is disabled. */
export function ConnectorBadges({ connector }: { readonly connector: ListedConnector }): ReactNode {
  return (
    <>
      {connector.source.kind === 'custom' ? <Badge>Custom</Badge> : null}
      {isCustom(connector) && !connector.source.enabled ? (
        <Badge variant="danger">Disabled by an administrator</Badge>
      ) : null}
    </>
  );
}
