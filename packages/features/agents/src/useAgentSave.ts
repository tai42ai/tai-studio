/**
 * The agent editor's save: the body a draft posts — a new agent's create, or a template's
 * next version — and, once refused, where the refusal shows. A save waits for the installed
 * kinds, since the body reads the chosen kind's capabilities; a refusal whose field has no
 * control on screen shows under the footer. A save that lands puts the template it returns in
 * the cache before anything reads it as landed. A save reads as in flight until what its
 * `onLanded` returns has settled. A refusal that comes once the form is gone is the page's line.
 */
import type { AgentKind, AgentTemplate } from '@tai42/api-client';
import { useApi, useToldOnceGone, type WriteLineEnds } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { agentBody, type AgentDraft } from './agent-draft';
import { useAgentKinds } from './agent-reads';
import { type SaveRefusal, saveRefusalOf } from './agent-save-refusal';
import { showsKindControl } from './AgentIdentitySection';
import { kindSettingsSchema } from './AgentKindSettingsSection';
import { showsNetworkControl, useNetworkCeiling } from './AgentNetworkSection';
import { agentTemplateKey } from './keys';

export interface AgentSaveOptions {
  readonly isNew: boolean;
  /** The chosen kind, where it is installed. */
  readonly kind: AgentKind | undefined;
  /** The page's line of a save refused once the form is gone. */
  readonly lineEnds: WriteLineEnds;
  /** Called with the draft that was saved and the template it became. */
  readonly onLanded: (saved: AgentDraft, template: AgentTemplate) => void | Promise<void>;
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

export function useAgentSave({ isNew, kind, lineEnds, onLanded }: AgentSaveOptions): AgentSave {
  const api = useApi();
  const queryClient = useQueryClient();
  const kinds = useAgentKinds();
  const ceiling = useNetworkCeiling();
  const tellOnceGone = useToldOnceGone(lineEnds.failed);
  const mutation = useMutation({
    onMutate: lineEnds.opened,
    mutationFn: (draft: AgentDraft) => {
      const body = agentBody(draft, { kind });
      return isNew
        ? api.createAgent({ name: draft.name, ...body })
        : api.saveAgentVersion(draft.name, body);
    },
    onSuccess: (template, saved) => {
      queryClient.setQueryData(agentTemplateKey(template.name), template);
      return onLanded(saved, template);
    },
    onError: (error, { name }) => {
      tellOnceGone({ error, scope: 'save agent', about: `save agent ${name}` });
    },
  });
  const { error } = mutation;
  const kindShown = showsKindControl(kinds);
  const networkShown = showsNetworkControl(ceiling);
  const kindSettingsShown = kindSettingsSchema(kind) !== null;
  const refusal = useMemo(
    () =>
      saveRefusalOf(error, (field) => {
        if (field === 'kind') return kindShown;
        if (field === 'network') return networkShown;
        if (field === 'kindSettings') return kindSettingsShown;
        return true;
      }),
    [error, kindShown, networkShown, kindSettingsShown],
  );
  return {
    save: (draft) => {
      mutation.mutate(draft);
    },
    ready: kinds.data !== undefined,
    isPending: mutation.isPending,
    refusal,
    reset: () => {
      mutation.reset();
    },
  };
}
