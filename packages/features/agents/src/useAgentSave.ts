/**
 * The agent editor's save: the body a draft posts — a new agent's create, or a template's
 * next version — and, once refused, where the refusal shows. A save waits for the installed
 * kinds, since the body reads the chosen kind's capabilities; a refusal whose field has no
 * control on screen shows under the footer.
 */
import type { AgentDefaults, AgentKind, AgentTemplate } from '@tai42/api-client';
import { useApi } from '@tai42/studio-sdk';
import { useMutation } from '@tanstack/react-query';
import { useMemo } from 'react';

import { agentBody, type AgentDraft } from './agent-draft';
import { useAgentKinds } from './agent-reads';
import {
  type AgentField,
  placeRefusal,
  type SaveRefusal,
  saveRefusalOf,
} from './agent-save-refusal';
import { showsKindControl } from './AgentIdentitySection';
import { kindSettingsSchema } from './AgentKindSettingsSection';
import { showsNetworkControl, useNetworkCeiling } from './AgentNetworkSection';

export interface AgentSaveOptions {
  readonly isNew: boolean;
  readonly defaults: AgentDefaults;
  /** The template stores no `tools` (or is new). */
  readonly followsDefaultTools: boolean;
  /** The chosen kind, where it is installed. */
  readonly kind: AgentKind | undefined;
  /** Called with the draft that was saved and the template it became. */
  readonly onLanded: (saved: AgentDraft, template: AgentTemplate) => void;
}

export interface AgentSave {
  /** Post the draft. */
  readonly save: (draft: AgentDraft) => void;
  /** The installed kinds are read, so a save may post. */
  readonly ready: boolean;
  readonly isPending: boolean;
  /** The refused save as the form shows it, or `null`; one object per refused save while its field holds. */
  readonly refusal: SaveRefusal | null;
  /** Clear the refusal. */
  readonly reset: () => void;
}

export function useAgentSave({
  isNew,
  defaults,
  followsDefaultTools,
  kind,
  onLanded,
}: AgentSaveOptions): AgentSave {
  const api = useApi();
  const kinds = useAgentKinds();
  const ceiling = useNetworkCeiling();
  const mutation = useMutation({
    mutationFn: (draft: AgentDraft) => {
      const body = agentBody(draft, { defaults, followsDefaultTools, kind });
      return isNew ? api.createAgent(draft.name, body) : api.saveAgentVersion(draft.name, body);
    },
    onSuccess: (template, saved) => {
      onLanded(saved, template);
    },
  });
  const { isError, error } = mutation;
  const refused = useMemo(() => (isError ? saveRefusalOf(error) : null), [isError, error]);
  const onScreen = (field: AgentField): boolean => {
    if (field === 'kind') return showsKindControl(kinds);
    if (field === 'network') return showsNetworkControl(ceiling);
    if (field === 'kindSettings') return kindSettingsSchema(kind) !== null;
    return true;
  };
  return {
    save: (draft) => {
      mutation.mutate(draft);
    },
    ready: kinds.data !== undefined,
    isPending: mutation.isPending,
    refusal: refused === null ? null : placeRefusal(refused, onScreen),
    reset: () => {
      mutation.reset();
    },
  };
}
