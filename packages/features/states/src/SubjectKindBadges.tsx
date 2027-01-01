/** A state's subject kinds as badges, the one the platform validates drawn as the primary. */
import { servedConstants } from '@tai42/api-client';
import { Badge } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export function SubjectKindBadges({ kinds }: { readonly kinds: readonly string[] }): ReactNode {
  return kinds.map((kind) => (
    <Badge key={kind} variant={kind === servedConstants.PERSON_KIND ? 'primary' : 'neutral'}>
      {kind}
    </Badge>
  ));
}
