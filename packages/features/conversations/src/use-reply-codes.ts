/**
 * The replies the picked door admits. The last door's answer stands while the next one's loads,
 * so the platform's replies, the same on every door, stay on screen.
 */
import { API_ROUTE_DOOR, channelDoor, type ConversationReplyCodes } from '@tai42/api-client';
import { useApi } from '@tai42/studio-sdk';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { conversationReplyCodesKey } from './keys';
import type { RouteFormValue } from './route-schema';

/** The wire door of the delivery picked so far; `undefined` until one is named. */
function pickedDoor({
  door,
  channel = '',
}: NonNullable<RouteFormValue['delivery']>): string | undefined {
  if (door === 'api') return API_ROUTE_DOOR;
  return door === 'channel' && channel !== '' ? channelDoor(channel) : undefined;
}

export function useReplyCodes(
  delivery: NonNullable<RouteFormValue['delivery']>,
): UseQueryResult<ConversationReplyCodes> {
  const api = useApi();
  const door = pickedDoor(delivery);
  return useQuery({
    queryKey: conversationReplyCodesKey(door),
    queryFn: ({ signal }) => api.listConversationReplyCodes(door, signal),
    placeholderData: keepPreviousData,
  });
}
