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

/** One session with its usage (`GET /api/sessions/{id}`). */
export const sessionDetail = openapi.sessionDetail;
export type SessionDetail = z.infer<typeof sessionDetail>;

/** The bodies the session acts take; an optional member left out is the server's default. */
export const sessionOpen = openapi.sessionOpen;
export type SessionOpen = z.input<typeof sessionOpen>;
export const sessionClose = openapi.sessionClose;
export type SessionClose = z.input<typeof sessionClose>;
export const sessionVersionMove = openapi.sessionVersionMove;
export type SessionVersionMove = z.input<typeof sessionVersionMove>;
export const sessionFork = openapi.sessionFork;
export type SessionFork = z.input<typeof sessionFork>;
export const sessionRewind = openapi.sessionRewind;
export type SessionRewind = z.input<typeof sessionRewind>;

/** An input taken: its id, and its turn, `null` while the input waits for one. */
export const inputAccepted = openapi.inputAccepted;
export type InputAccepted = z.infer<typeof inputAccepted>;

/** A stop taken: the turn it stops. */
export const stopAccepted = openapi.stopAccepted;
export type StopAccepted = z.infer<typeof stopAccepted>;

/** A workspace put: the path it landed at and the bytes sent. */
export const filePut = openapi.filePut;
export type FilePut = z.infer<typeof filePut>;

/** An uploaded media: the id an input attaches it by, its kind and the type the server read from its bytes. */
export const mediaAccepted = openapi.mediaAccepted;
export type MediaAccepted = z.infer<typeof mediaAccepted>;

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

/** A workspace directory's listing. */
export const workspaceListing = z.object({ entries: z.array(workspaceEntry) });
export type WorkspaceListing = z.infer<typeof workspaceListing>;
