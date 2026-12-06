/**
 * The agent editor form's sections, in order, each wired to its part of the draft: a
 * refusal under the field it names, every control disabled while the form is. *Kind
 * settings* joins them only for a kind whose schema declares a setting.
 */
import type { AgentDefaults, AgentKind } from '@tai42/api-client';
import type { FormPageSection, JsonSchema } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { type AgentDraft, allowsCustomImage, sameTools } from './agent-draft';
import type { AgentField, SaveRefusal } from './agent-save-refusal';
import { AgentEnvironmentSection } from './AgentEnvironmentSection';
import { AgentIdentitySection } from './AgentIdentitySection';
import { AgentInstructionsSection } from './AgentInstructionsSection';
import { AgentKindSettingsSection } from './AgentKindSettingsSection';
import { AgentNetworkSection } from './AgentNetworkSection';
import { AgentSessionsSection } from './AgentSessionsSection';
import { AgentSkillsSection } from './AgentSkillsSection';
import { AgentToolsSection } from './AgentToolsSection';

/** The form's sections, in order, as the section nav links them. */
export function editorSections(showKindSettings: boolean): FormPageSection[] {
  const sections: FormPageSection[] = [
    { id: 'agent-identity', title: 'Identity' },
    { id: 'agent-instructions', title: 'Instructions' },
    { id: 'agent-environment', title: 'Environment' },
    { id: 'agent-skills', title: 'Skills' },
    { id: 'agent-tools', title: 'Tools' },
    { id: 'agent-network', title: 'Network' },
    { id: 'agent-sessions', title: 'Sessions' },
  ];
  if (showKindSettings) sections.push({ id: 'agent-kind-settings', title: 'Kind settings' });
  return sections;
}

function fieldError(refusal: SaveRefusal | null, field: AgentField): string | undefined {
  return refusal !== null && refusal.field === field ? refusal.message : undefined;
}

export interface AgentEditorSectionsProps {
  readonly draft: AgentDraft;
  readonly change: (patch: Partial<AgentDraft>) => void;
  readonly isNew: boolean;
  readonly defaults: AgentDefaults;
  /** The template stores no `tools` (or is new). */
  readonly followsDefaultTools: boolean;
  /** The chosen kind, where it is installed. */
  readonly kind: AgentKind | undefined;
  /** The chosen kind's settings schema, or `null` where it declares no setting. */
  readonly schema: JsonSchema | null;
  readonly refusal: SaveRefusal | null;
  readonly disabled: boolean;
}

export function AgentEditorSections({
  draft,
  change,
  isNew,
  defaults,
  followsDefaultTools,
  kind,
  schema,
  refusal,
  disabled,
}: AgentEditorSectionsProps): ReactNode {
  return (
    <>
      <AgentIdentitySection
        name={draft.name}
        isNew={isNew}
        onNameChange={(name) => {
          change({ name });
        }}
        kind={draft.kind}
        onKindChange={(next) => {
          // The settings belong to the kind, so another kind starts from none.
          change({ kind: next, kindSettings: next === draft.kind ? draft.kindSettings : {} });
        }}
        nameError={fieldError(refusal, 'name')}
        kindError={fieldError(refusal, 'kind')}
        disabled={disabled}
      />
      <AgentInstructionsSection
        instructions={draft.instructions}
        onChange={(instructions) => {
          change({ instructions });
        }}
        error={fieldError(refusal, 'instructions')}
        disabled={disabled}
      />
      <AgentEnvironmentSection
        packages={draft.packages}
        onPackagesChange={(packages) => {
          change({ packages });
        }}
        image={draft.image}
        onImageChange={(image) => {
          change({ image });
        }}
        customImage={allowsCustomImage(kind)}
        disabled={disabled}
      />
      <AgentSkillsSection
        skills={draft.skills}
        onChange={(skills) => {
          change({ skills });
        }}
        error={fieldError(refusal, 'skills')}
        disabled={disabled}
      />
      <AgentToolsSection
        tools={draft.tools}
        onChange={(tools) => {
          change({ tools });
        }}
        followsDefault={followsDefaultTools && sameTools(draft.tools, defaults.tools)}
        error={fieldError(refusal, 'tools')}
        disabled={disabled}
      />
      <AgentNetworkSection
        network={draft.network}
        onChange={(network) => {
          change({ network });
        }}
        error={fieldError(refusal, 'network')}
        disabled={disabled}
      />
      <AgentSessionsSection
        keepRunning={draft.keepRunning}
        onChange={(keepRunning) => {
          change({ keepRunning });
        }}
        disabled={disabled}
      />
      {schema === null ? null : (
        <AgentKindSettingsSection
          schema={schema}
          value={draft.kindSettings}
          onChange={(kindSettings) => {
            change({ kindSettings });
          }}
          error={fieldError(refusal, 'kindSettings')}
          disabled={disabled}
        />
      )}
    </>
  );
}
