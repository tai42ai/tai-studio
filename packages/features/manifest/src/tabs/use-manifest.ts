/** The preserved manifest (`GET /api/manifest`): one fetch serves every part that draws it. */
import { useApi, useRegisterRefreshableRead } from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';

import { manifestKey } from '../keys';

export function useManifest() {
  const api = useApi();
  const query = useQuery({
    queryKey: manifestKey,
    queryFn: ({ signal }) => api.getManifest(signal),
  });
  useRegisterRefreshableRead(query);
  return query;
}
