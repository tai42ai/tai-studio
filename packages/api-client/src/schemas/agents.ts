/** An agent template's visibility, as the template listing serves it. */
import type { z } from 'zod';

import type * as openapi from '../generated/openapi-schemas';

/** Who reads a template: its owner alone, or whom it is shared with too. */
export type AgentVisibility = z.infer<typeof openapi.agentTemplateEntry>['visibility'];
