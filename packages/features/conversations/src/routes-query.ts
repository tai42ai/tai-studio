/** The read of the stored routing rows, one for every reader of the route list. */
import type { ApiClient } from '@tai42/api-client';
import { queryOptions } from '@tanstack/react-query';

import { conversationRoutesKey } from './keys';

export const conversationRoutesQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: conversationRoutesKey,
    queryFn: ({ signal }) => api.listConversationRoutes(signal),
  });
