/**
 * The ownership door's wire types: the administrator's view of team things
 * (`/api/ownership/team-things`) with its three acts, and the caller's own things
 * (`/api/ownership/my-things`).
 */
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

/** The transfer's body: the receiving person's principal, the caller's own where `to` is absent or `null`. */
export const teamThingTransfer = openapi.transferBody;
export type TeamThingTransfer = z.input<typeof teamThingTransfer>;

/** A kind's noun: one of its things, and several. */
export const kindNoun = openapi.kindNoun;
export type KindNoun = z.infer<typeof kindNoun>;

/** One registered kind: its noun and its share route's template, `null` where its things are not shared from the list. */
export const myThingKind = openapi.myThingKindView;
export type MyThingKind = z.infer<typeof myThingKind>;

/**
 * One thing the caller owns. `name` is the key its kind's routes address it by, `label` what
 * the kind's own list shows first. `shared_with` is `null` for a private thing and `*` for one
 * shared with everyone. `share_path` and `unshare_path` are the thing's own routes, `null` where
 * its kind has none.
 */
export const myThing = openapi.myThingView;
export type MyThing = z.infer<typeof myThing>;

/** One page of the caller's things beside every registered kind, `next` set while more rows follow. */
export const myThingsPage = openapi.myThingsPageView;
export type MyThingsPage = z.infer<typeof myThingsPage>;
