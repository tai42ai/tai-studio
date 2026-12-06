/** The agents list's wire types: `GET /api/agents`, the caller's agent templates. */
import type { z } from 'zod';

import * as openapi from './generated/openapi-schemas';

/** One agent template as the list returns it. */
export const agentSummary = openapi.agentTemplateEntry;

export const agentList = openapi.agentTemplateListing;

export type AgentSummary = z.infer<typeof agentSummary>;
export type AgentListing = z.infer<typeof agentList>;
