/**
 * The register card of the hooks page: the blank {@link RegisterHookForm} for a caller who may
 * register a hook, else the line that says it is outside their access, and none of the form's
 * reads.
 */
import { apiRoutes } from '@tai42/api-client';
import { Card, OutsideAccessNote, useCanWrite } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { RegisterHookForm } from './RegisterHookForm';

export function RegisterHookCard(): ReactNode {
  const canRegister = useCanWrite(apiRoutes.post_api_hooks.path);
  return (
    <Card>
      <h2 style={{ margin: '0 0 var(--tai-space-4)', fontSize: 'var(--tai-text-lg)' }}>
        Register hook
      </h2>
      {canRegister ? (
        <RegisterHookForm />
      ) : (
        <OutsideAccessNote>
          Registering a hook is outside your access — it needs write access to hooks.
        </OutsideAccessNote>
      )}
    </Card>
  );
}
