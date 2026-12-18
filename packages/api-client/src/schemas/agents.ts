/** An agent template's visibility, as the template listing serves it. */
import type { AgentSummary } from '../agents';

/** Who reads a template: its owner alone, or whom it is shared with too. */
export type AgentVisibility = AgentSummary['visibility'];
