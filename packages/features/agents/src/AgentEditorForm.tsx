/**
 * The agent editor's one form: its sections in order, then the footer — "Save
 * as v<n+1>" and "Cancel". While saving the button reads "Saving…". A refused save shows
 * the server's text under the field it names, or under the footer; a conflict adds
 * "Reload". The form registers its unsaved edits with the page's dirty guard, and a save
 * that lands clears them before the page moves on. The form sits in the editor's sectioned
 * page, its section nav naming *Kind settings* only for a kind that has settings.
 */
import type { AgentDefaults, AgentTemplate } from '@tai42/api-client';
import {
  Button,
  type FormPageSection,
  SectionedFormPage,
  useApi,
  useAppNavigate,
  useRegisterDirty,
} from '@tai42/studio-sdk';
import { useMutation } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { flushSync } from 'react-dom';

import {
  agentBody,
  type AgentDraft,
  allowsCustomImage,
  draftChanged,
  sameTools,
} from './agent-draft';
import { useAgentKinds } from './agent-reads';
import { type SaveRefusal, saveRefusalOf } from './agent-save-refusal';
import { AgentEnvironmentSection } from './AgentEnvironmentSection';
import { AgentIdentitySection } from './AgentIdentitySection';
import { AgentInstructionsSection } from './AgentInstructionsSection';
import { AgentKindSettingsSection, kindSettingsSchema } from './AgentKindSettingsSection';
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

export interface AgentEditorFormProps {
  /** The draft the form opens on. */
  readonly initial: AgentDraft;
  readonly isNew: boolean;
  /** The newest version the template has; `0` for a new agent. */
  readonly newestVersion: number;
  readonly defaults: AgentDefaults;
  /** The template stores no `tools` (or is new). */
  readonly followsDefaultTools: boolean;
  readonly onSaved: (template: AgentTemplate) => void;
  readonly onReload: () => void;
  /** The editor page's right rail. */
  readonly rail?: ReactNode;
}

function fieldError(refusal: SaveRefusal | null, field: SaveRefusal['field']): string | undefined {
  return refusal !== null && refusal.field === field && field !== null
    ? refusal.message
    : undefined;
}

function EditorFooter({
  newestVersion,
  saving,
  canSave,
  refusal,
  onSave,
  onReload,
}: {
  readonly newestVersion: number;
  readonly saving: boolean;
  readonly canSave: boolean;
  readonly refusal: SaveRefusal | null;
  readonly onSave: () => void;
  readonly onReload: () => void;
}): ReactNode {
  const navigate = useAppNavigate();
  const footerRefusal = refusal !== null && refusal.field === null ? refusal : null;
  return (
    <div className="tai-stack tai-stack-2">
      <div className="tai-row">
        <Button type="button" variant="primary" disabled={saving || !canSave} onClick={onSave}>
          {saving ? 'Saving…' : `Save as v${String(newestVersion + 1)}`}
        </Button>
        <Button
          type="button"
          onClick={() => {
            navigate('agents', {});
          }}
        >
          Cancel
        </Button>
      </div>
      {footerRefusal === null ? null : (
        <div className="tai-row" role="alert">
          <span className="tai-field-error">{footerRefusal.message}</span>
          {footerRefusal.conflict ? (
            <Button type="button" onClick={onReload}>
              Reload
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function AgentEditorForm({
  initial,
  isNew,
  newestVersion,
  defaults,
  followsDefaultTools,
  onSaved,
  onReload,
  rail,
}: AgentEditorFormProps): ReactNode {
  const api = useApi();
  const kinds = useAgentKinds();
  const [draft, setDraft] = useState(initial);
  // The draft the form compares against: what it opened on, then what it last saved.
  const [baseline, setBaseline] = useState(initial);
  useRegisterDirty(draftChanged(draft, baseline));

  const kind = kinds.data?.items.find((item) => item.name === draft.kind);
  const schema = kindSettingsSchema(kind);
  const save = useMutation({
    mutationFn: () => {
      const body = agentBody(draft, { defaults, followsDefaultTools, kind });
      return isNew ? api.createAgent(draft.name, body) : api.saveAgentVersion(draft.name, body);
    },
    onSuccess: (template) => {
      // Commit the clean state, its dirty registration included, before the page moves on.
      flushSync(() => {
        setBaseline(draft);
      });
      onSaved(template);
    },
  });
  const refusal = save.isError ? saveRefusalOf(save.error) : null;
  const disabled = save.isPending;
  const change = (patch: Partial<AgentDraft>): void => {
    setDraft((current) => ({ ...current, ...patch }));
  };

  return (
    <SectionedFormPage
      sections={editorSections(schema !== null)}
      navLabel="Agent sections"
      rail={rail}
    >
      <form
        className="tai-stack"
        aria-label={isNew ? 'New agent' : `Agent ${initial.name}`}
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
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
          />
        )}
        <EditorFooter
          newestVersion={newestVersion}
          saving={save.isPending}
          canSave={draft.kind !== ''}
          refusal={refusal}
          onSave={() => {
            save.mutate();
          }}
          onReload={() => {
            save.reset();
            onReload();
          }}
        />
      </form>
    </SectionedFormPage>
  );
}
