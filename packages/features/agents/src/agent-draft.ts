/**
 * The agent editor's draft: the form's values, read from a template (or, for a new agent,
 * from the deployment's defaults) and turned back into the body a save posts. The draft
 * holds everything the save reads of the copy it opened on; a skill it holds as `{name, source}`.
 * The body a save posts leaves out every stored folder's `files` in `kind_settings`, found by the
 * kind's schema: the platform pins them at the save and no body carries them.
 *
 * Two fields store nothing when left as they read: `tools` on a template that stores none
 * shows the deployment default, and a save with that default unchanged stores no `tools`
 * so the agent keeps following it; `network` "Not set" stores no `network`.
 */
import type {
  AgentDefaults,
  AgentKind,
  AgentNetworkTier,
  AgentTemplate,
  AgentTemplateBody,
  AgentTemplateSkill,
  AgentTemplateTools,
} from '@tai42/api-client';
import { withoutStoredFolderFiles } from '@tai42/studio-sdk';

import { kindSettingsSchema } from './AgentKindSettingsSection';

export interface AgentPackages {
  readonly apt: readonly string[];
  readonly pip: readonly string[];
  readonly npm: readonly string[];
}

export interface AgentDraft {
  readonly name: string;
  readonly kind: string;
  readonly instructions: string;
  readonly packages: AgentPackages;
  /** The custom image ref; empty for the kind's base image. */
  readonly image: string;
  readonly skills: readonly AgentTemplateSkill[];
  readonly tools: AgentTemplateTools;
  /** The deployment default this copy follows while its tools are unchanged; `null` where the copy pins its tools. */
  readonly defaultTools: AgentTemplateTools | null;
  readonly network: AgentNetworkTier | null;
  readonly keepRunning: boolean;
  readonly kindSettings: Readonly<Record<string, unknown>>;
}

const NO_PACKAGES: AgentPackages = { apt: [], pip: [], npm: [] };

/** A new agent's draft: the default agent file as its instructions, the default tools. */
export function newAgentDraft(defaults: AgentDefaults): AgentDraft {
  return {
    name: '',
    kind: '',
    instructions: defaults.instructions,
    packages: NO_PACKAGES,
    image: '',
    skills: [],
    tools: defaults.tools,
    defaultTools: defaults.tools,
    network: null,
    keepRunning: false,
    kindSettings: {},
  };
}

/** The draft of a template's active version; a template that stores no `tools` shows the default. */
export function templateDraft(template: AgentTemplate, defaults: AgentDefaults): AgentDraft {
  const packages = template.environment?.packages;
  return {
    name: template.name,
    kind: template.kind,
    instructions: template.instructions,
    packages:
      packages === null || packages === undefined
        ? NO_PACKAGES
        : { apt: packages.apt, pip: packages.pip, npm: packages.npm },
    image: template.environment?.image ?? '',
    skills: template.skills.map(({ name, source }) => ({ name, source })),
    tools: template.tools ?? defaults.tools,
    defaultTools: template.tools === null ? defaults.tools : null,
    network: template.network,
    keepRunning: template.keep_running,
    kindSettings: template.kind_settings,
  };
}

export function sameTools(a: AgentTemplateTools, b: AgentTemplateTools): boolean {
  if (typeof a === 'string' || typeof b === 'string') return a === b;
  return a.length === b.length && a.every((entry, index) => entry === b[index]);
}

/** The draft's tools are the default it follows, so a save stores none. */
export function keepsDefaultTools(draft: AgentDraft): boolean {
  return draft.defaultTools !== null && sameTools(draft.tools, draft.defaultTools);
}

export interface BodyContext {
  /** The chosen kind, where it is installed. */
  readonly kind: AgentKind | undefined;
}

/** Whether the kind lets a template replace its base image. */
export function allowsCustomImage(kind: AgentKind | undefined): boolean {
  return kind?.capabilities.custom_image === true;
}

/**
 * The body a save posts. The image field shows only for a kind that allows a custom image,
 * and a field the form does not show sends nothing. `kind_settings` goes without the `files`
 * of each stored folder the kind's schema marks, and as held where the kind declares no setting.
 */
export function agentBody(draft: AgentDraft, context: BodyContext): AgentTemplateBody {
  const { apt, pip, npm } = draft.packages;
  const anyPackage = apt.length + pip.length + npm.length > 0;
  const settingsSchema = kindSettingsSchema(context.kind);
  const image =
    allowsCustomImage(context.kind) && draft.image.trim() !== '' ? draft.image.trim() : null;
  return {
    kind: draft.kind,
    instructions: draft.instructions,
    environment: {
      image,
      packages: anyPackage ? { apt: [...apt], pip: [...pip], npm: [...npm] } : null,
    },
    skills: draft.skills.map((skill) => ({ ...skill })),
    tools: keepsDefaultTools(draft)
      ? null
      : typeof draft.tools === 'string'
        ? draft.tools
        : [...draft.tools],
    network: draft.network,
    keep_running: draft.keepRunning,
    kind_settings:
      settingsSchema === null
        ? { ...draft.kindSettings }
        : withoutStoredFolderFiles(draft.kindSettings, settingsSchema),
  };
}

/** The draft differs from the one the form opened on. */
export function draftChanged(draft: AgentDraft, initial: AgentDraft): boolean {
  return JSON.stringify(draft) !== JSON.stringify(initial);
}
