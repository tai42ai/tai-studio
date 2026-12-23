/** The share act's wire types: who an owned record is shared with, as every kind's share route reads and answers it. */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/** The share act's body: whom it names — every principal of the deployment (`*`), or the principals listed. */
export const shareRequest = openapi.shareRequest;
export type ShareRequest = z.infer<typeof shareRequest>;
export type ShareAudience = ShareRequest['with'];

/** A record's sharing after a share or an unshare: its name, its visibility and whom it is shared with. */
export const sharedRecord = openapi.sharedRecordView;
export type SharedRecord = z.infer<typeof sharedRecord>;
