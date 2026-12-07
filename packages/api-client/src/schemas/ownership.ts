/** The administrator's view of team things (`/api/ownership/team-things`) and its three acts' answers. */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/** One team thing as the view serves it: its kind, name, owner and whether it is enabled — nothing of its content. */
export const teamThing = openapi.teamThingView;
export type TeamThing = z.infer<typeof teamThing>;

/** Where the next page of the view starts: the last row's kind and name. */
export const teamThingCursor = openapi.teamThingCursorView;
export type TeamThingCursor = z.infer<typeof teamThingCursor>;

/** One page of the view, `next` set while more rows follow. */
export const teamThingPage = openapi.teamThingPageView;
export type TeamThingPage = z.infer<typeof teamThingPage>;

/** A transfer's answer: the view's fields and the two the transfer wrote. */
export const transferredThing = openapi.transferredThingView;
export type TransferredThing = z.infer<typeof transferredThing>;
