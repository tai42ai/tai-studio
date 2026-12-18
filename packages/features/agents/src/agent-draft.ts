/**
 * The agent editor's draft: the form's values, read from a template (or, for a new agent,
 * from the deployment's defaults) and turned back into the body a save posts. The draft
 * holds everything the save reads of the copy it opened on. A folder it holds as a save names
 * it: an installed skill as `{name, item}`, any other skill or kind folder as `{name, source}`,
 * since the platform resolves an installed skill's `source` and `version` and pins every
 * folder's `files` at the save, and no body carries them.
 * `kind_settings` is the kind's: held as stored and sent back as held.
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
  AgentTemplateTools,
} from '@tai42/api-client';

export interface AgentPackages {
  readonly apt: readonly string[];
  readonly pip: readonly string[];
  readonly npm: readonly string[];
}

/** A folder as a save names it: an installed skill by its `item`, any other folder by its `source`. */
export type DraftFolder =
  | { readonly name: string; readonly item: string }
  | { readonly name: string; readonly source: string };

type ReadFolder = AgentTemplate['skills'][number];

function sourceFolder({ name, source }: ReadFolder): DraftFolder {
  if (source === null) throw new Error(`The template's folder ${name} names no source.`);
  return { name, source };
}

function skillFolder(folder: ReadFolder): DraftFolder {
  return folder.item === null ? sourceFolder(folder) : { name: folder.name, item: folder.item };
}

export interface AgentDraft {
  readonly name: string;
  readonly kind: string;
  readonly instructions: string;
  readonly packages: AgentPackages;
  /** The custom image ref; empty for the kind's base image. */
  readonly image: string;
  readonly skills: readonly DraftFolder[];
  readonly tools: AgentTemplateTools;
  /** The deployment default this copy follows while its tools are unchanged; `null` where the copy pins its tools. */
  readonly defaultTools: AgentTemplateTools | null;
  readonly network: AgentNetworkTier | null;
  readonly keepRunning: boolean;
  readonly kindFolders: readonly DraftFolder[];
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
    kindFolders: [],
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
    skills: template.skills.map(skillFolder),
    tools: template.tools ?? defaults.tools,
    defaultTools: template.tools === null ? defaults.tools : null,
    network: template.network,
    keepRunning: template.keep_running,
    kindFolders: template.kind_folders.map(sourceFolder),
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
 * and a field the form does not show sends nothing.
 */
export function agentBody(draft: AgentDraft, context: BodyContext): AgentTemplateBody {
  const { apt, pip, npm } = draft.packages;
  const anyPackage = apt.length + pip.length + npm.length > 0;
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
    kind_folders: draft.kindFolders.map((folder) => ({ ...folder })),
    tools: keepsDefaultTools(draft)
      ? null
      : typeof draft.tools === 'string'
        ? draft.tools
        : [...draft.tools],
    network: draft.network,
    keep_running: draft.keepRunning,
    kind_settings: { ...draft.kindSettings },
  };
}

/** The draft differs from the one the form opened on. */
export function draftChanged(draft: AgentDraft, initial: AgentDraft): boolean {
  return JSON.stringify(draft) !== JSON.stringify(initial);
}
