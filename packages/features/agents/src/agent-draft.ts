/**
 * The agent editor's draft: the form's values, read from a template (or, for a new agent,
 * from the deployment's defaults) and turned back into the body a save posts. The draft
 * holds everything the save reads of the copy it opened on. A save names an installed skill as
 * `{name, item}` and any other skill or kind folder as `{name, source}`: the platform resolves an
 * installed skill's `source` and `version` and pins every folder's `files` at the save. The
 * draft also holds the version a saved installed skill was pinned at, which no body carries.
 * `kind_settings` is the kind's: held as stored and sent back as held.
 *
 * Two fields store nothing when left as they read: `tools` on a template that stores none
 * shows the deployment default, and a save with that default unchanged stores no `tools`
 * so the agent keeps following it; the deployment's default sandbox profile stores no name.
 */
import type {
  AgentDefaults,
  AgentKind,
  AgentTemplate,
  AgentTemplateBody,
  AgentTemplateTools,
  ConversionLine,
  RetryLevel,
} from '@tai42/api-client';

export interface AgentPackages {
  readonly apt: readonly string[];
  readonly pip: readonly string[];
  readonly npm: readonly string[];
}

/** A folder of the caller's stored files, named by its `source`. */
export interface DraftStoredFolder {
  readonly name: string;
  readonly source: string;
}

/**
 * An installed skill, named by its `item`. `version` is the version its saved copy was pinned at
 * (`pinned`), or, for one chosen in this edit, the installed version the listing gave at the choice.
 */
export interface DraftInstalledSkill {
  readonly name: string;
  readonly item: string;
  readonly version: string;
  readonly pinned: boolean;
}

/** A skill: an installed skill or a folder of stored files. */
export type DraftSkill = DraftInstalledSkill | DraftStoredFolder;

type ReadFolder = AgentTemplate['skills'][number];
type BodyFolder = NonNullable<AgentTemplateBody['skills']>[number];

export function isInstalledSkill(skill: DraftSkill): skill is DraftInstalledSkill {
  return 'item' in skill;
}

function draftKindFolder({ name, source }: ReadFolder): DraftStoredFolder {
  if (source === null) throw new Error(`The template's kind folder ${name} names no source.`);
  return { name, source };
}

function draftSkill({ name, item, source, version }: ReadFolder): DraftSkill {
  if (item !== null) {
    if (version === null) throw new Error(`The template's skill ${name} names no pinned version.`);
    return { name, item, version, pinned: true };
  }
  if (source === null) {
    throw new Error(`The template's skill ${name} names neither an item nor a source.`);
  }
  return { name, source };
}

function skillBody(skill: DraftSkill): BodyFolder {
  return isInstalledSkill(skill)
    ? { name: skill.name, item: skill.item }
    : { name: skill.name, source: skill.source };
}

export interface AgentDraft {
  readonly name: string;
  readonly kind: string;
  readonly instructions: string;
  readonly packages: AgentPackages;
  /** The custom image ref; empty for the kind's base image. */
  readonly image: string;
  readonly skills: readonly DraftSkill[];
  readonly tools: AgentTemplateTools;
  /** The deployment default this copy follows while its tools are unchanged; `null` where the copy pins its tools. */
  readonly defaultTools: AgentTemplateTools | null;
  /** When a failed call of the agent's tools is made again; `undefined` for a new agent's default. */
  readonly retry: RetryLevel | undefined;
  /** The sandbox profile's name; `null` for the deployment's default. */
  readonly sandboxProfile: string | null;
  readonly keepRunning: boolean;
  /** Seconds an ended session is kept, as typed; empty for the deployment's retention. */
  readonly retentionSeconds: string;
  readonly kindFolders: readonly DraftStoredFolder[];
  readonly kindSettings: Readonly<Record<string, unknown>>;
  /** The template's conversion lines, which the form does not show; `undefined` for a new agent. */
  readonly conversions: readonly ConversionLine[] | undefined;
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
    retry: undefined,
    sandboxProfile: null,
    keepRunning: false,
    retentionSeconds: '',
    kindFolders: [],
    kindSettings: {},
    conversions: undefined,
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
    skills: template.skills.map(draftSkill),
    tools: template.tools ?? defaults.tools,
    defaultTools: template.tools === null ? defaults.tools : null,
    retry: template.retry,
    sandboxProfile: template.sandbox_profile,
    keepRunning: template.keep_running,
    retentionSeconds: template.retention_seconds === null ? '' : String(template.retention_seconds),
    kindFolders: template.kind_folders.map(draftKindFolder),
    kindSettings: template.kind_settings,
    conversions: template.conversions,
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
    skills: draft.skills.map(skillBody),
    kind_folders: draft.kindFolders.map(({ name, source }) => ({ name, source })),
    tools: keepsDefaultTools(draft)
      ? null
      : typeof draft.tools === 'string'
        ? draft.tools
        : [...draft.tools],
    ...(draft.retry !== undefined ? { retry: draft.retry } : {}),
    sandbox_profile: draft.sandboxProfile,
    keep_running: draft.keepRunning,
    retention_seconds: draft.retentionSeconds === '' ? null : Number(draft.retentionSeconds),
    kind_settings: { ...draft.kindSettings },
    // A save replaces the whole version, so the lines go back as held.
    ...(draft.conversions !== undefined ? { conversions: [...draft.conversions] } : {}),
  };
}

/** The draft differs from the one the form opened on. */
export function draftChanged(draft: AgentDraft, initial: AgentDraft): boolean {
  return JSON.stringify(draft) !== JSON.stringify(initial);
}
