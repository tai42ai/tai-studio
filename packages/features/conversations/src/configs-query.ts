/** The read of the stored per-target configs, one for the table and the create form. */
import type { ApiClient } from '@tai42/api-client';
import { queryOptions } from '@tanstack/react-query';

import { conversationConfigsKey } from './keys';

export const conversationConfigsQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: conversationConfigsKey,
    queryFn: ({ signal }) => api.listConversationConfigs(signal),
  });
