/** The caller's sessions (`/api/sessions*`): the record, its enums, what it takes and its workspace's entries. */
import { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/** One session as its readers receive it: its record and its compute. */
export const session = openapi.sessionView;
export type Session = z.infer<typeof session>;

/** The session's own state; whether its sandbox is up is its {@link sessionCompute}. */
export const sessionState = session.shape.state;
export type SessionState = z.infer<typeof sessionState>;

export const sessionCompute = session.shape.compute;
export type SessionCompute = z.infer<typeof sessionCompute>;

/** The session's turn count and figures, each figure `null` where no turn reported a value of it. */
export const sessionUsage = openapi.sessionUsage;
export type SessionUsage = z.infer<typeof sessionUsage>;

/** The caller's sessions (`GET /api/sessions`), newest first. */
export const sessionListing = openapi.sessionListing;
export type SessionListing = z.infer<typeof sessionListing>;
export type SessionSummary = SessionListing['items'][number];

/** The id of an uploaded media file, as an input's `attachments` name it. */
export const mediaRef = openapi.sessionInput.shape.attachments.unwrap().element;
export type MediaRef = z.infer<typeof mediaRef>;

/**
 * One entry of a workspace directory's listing. Hand-written: the OpenAPI document describes the
 * files route's bytes, not its listing. A `file` is every entry that is no directory, a symbolic
 * link among them.
 */
export const workspaceEntry = z.object({
  name: z.string(),
  kind: z.enum(['file', 'dir']),
  bytes: z.number().int(),
  modified_at: z.iso.datetime({ offset: true }),
});
export type WorkspaceEntry = z.infer<typeof workspaceEntry>;
