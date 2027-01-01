/** The publications (`/api/publications*`), the deployment's publishing facts (`/api/publishing`) and what their writes take. */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/** One row of the list: a publication with its live version's number and files; `app_state` is an app's alone. */
export const publicationEntry = openapi.publicationEntry;
export type PublicationEntry = z.infer<typeof publicationEntry>;

/** The publications in the caller's reach (`GET /api/publications`), in name order. */
export const publicationListing = openapi.publicationListView;
export type PublicationListing = z.infer<typeof publicationListing>;

/** One publication with its live version, an app's version under test, and its settings. */
export const publication = openapi.publicationView;
export type Publication = z.infer<typeof publication>;

/** One version: `preview_address` is there where `preview_answers`. */
export const publicationVersion = openapi.publicationVersionView;
export type PublicationVersion = z.infer<typeof publicationVersion>;

/** Every version of a publication, oldest first. */
export const publicationVersions = openapi.publicationVersionListView;

/** The version a publish wrote, with its publication's `address`. */
export const publishedVersion = openapi.publishedVersionView;
export type PublishedVersion = z.infer<typeof publishedVersion>;

/** What a version holds: `files` and `source` are `null` on a version with no content. */
export type PublicationVersionBody = PublicationVersion['body'];

/** Where a version's content came from, told apart by `kind`. */
export type PublicationSource = NonNullable<PublicationVersionBody['source']>;

/** An app's live and test lanes, and the sandbox profile its settings name (`null`: the default). */
export const publicationApp = openapi.publicationAppView;
export type PublicationApp = z.infer<typeof publicationApp>;

/** One lane: the `version` it is to run, what its sandbox was last brought up with, and its last start. */
export type PublicationAppLane = PublicationApp['live'];

/** A lane's state, in the server's word. */
export type PublicationAppState = PublicationAppLane['state'];

/** The settings as they stand after a save, with what the page's tools run as. */
export const savedPublicationSettings = openapi.settingsWithRunsAs;
export type SavedPublicationSettings = z.infer<typeof savedPublicationSettings>;

/** The confirmation of a delete. */
export const publicationDeleted = openapi.publicationDeleted;

/** The publish domain in force and its source, the platform's own address, and the page kinds. */
export const publishingFacts = openapi.publishingView;
export type PublishingFacts = z.infer<typeof publishingFacts>;

/** A page kind the deployment has: its name, its label and the help of its target. */
export type PageKind = PublishingFacts['kinds'][number];

/** The bodies the writes take; an optional member left out is the server's default. */
export const publicationCreate = openapi.publicationCreate;
export type PublicationCreate = z.input<typeof publicationCreate>;
export const publicationRename = openapi.publicationRename;
export type PublicationRename = z.input<typeof publicationRename>;
export const versionGoLive = openapi.versionGoLive;
export type VersionGoLive = z.input<typeof versionGoLive>;

/** A member present is written, `null` clears it, and one left out stays as it is. */
export const publicationSettingsSave = openapi.settingsWithRunsAs;
export type PublicationSettingsSave = z.input<typeof publicationSettingsSave>;

/** A publish from a session (`session` and `path`) or from storage (`stored`). */
export const versionPublish = openapi.versionPublish;
export type VersionPublish = z.input<typeof versionPublish>;
