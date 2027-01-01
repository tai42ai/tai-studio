/**
 * The draft of a publication's settings and its save. While the draft is unchanged it follows the
 * settings as they are read again; once changed it holds until a save lands. Unsaved edits are
 * registered with the page's dirty guard. A refusal that comes once the page is gone is the
 * host's line.
 */
import { type Publication, refusedFieldFromError } from '@tai42/api-client';
import {
  type PlacedRefusal,
  placeRefusal,
  publicationKey,
  readAgainAfterPublicationWrite,
  useApi,
  useFollowCopy,
  useRegisterDirty,
  useToldOnceGone,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import {
  draftChanged,
  settingsBody,
  type SettingsDraft,
  settingsDraft,
} from './publication-settings-form';

const SCOPE = 'save publication settings';

export interface PublicationSettingsOptions {
  readonly publication: Publication;
  /** The page shows what the tools run as. */
  readonly showsRunsAs: boolean;
  /** The page is moving to the publication's new name, the draft with it. */
  readonly moving: boolean;
  readonly lineEnds: WriteLineEnds;
}

export interface PublicationSettingsForm {
  readonly draft: SettingsDraft;
  readonly change: (patch: Partial<SettingsDraft>) => void;
  readonly save: () => void;
  readonly isPending: boolean;
  /** The last save landed and nothing was edited since. */
  readonly saved: boolean;
  /** The refused save, under the setting it names or under the form. */
  readonly refusal: PlacedRefusal | null;
}

export function usePublicationSettings({
  publication,
  showsRunsAs,
  moving,
  lineEnds,
}: PublicationSettingsOptions): PublicationSettingsForm {
  const api = useApi();
  const queryClient = useQueryClient();
  const { name, kind } = publication;
  const stored = settingsDraft(publication);
  const [draft, setDraft] = useState(stored);
  // What the draft is compared with: the settings it opened on, then those last saved.
  const [baseline, setBaseline] = useState(stored);
  const changed = draftChanged(draft, baseline);
  useRegisterDirty(changed && !moving);

  const tellOnceGone = useToldOnceGone(lineEnds.failed);
  const save = useMutation({
    onMutate: lineEnds.opened,
    mutationFn: (sent: SettingsDraft) =>
      api.savePublicationSettings(name, settingsBody(sent, kind, showsRunsAs)),
    onSuccess: ({ runs_as, ...settings }, sent) => {
      setBaseline(sent);
      queryClient.setQueryData<Publication>(
        publicationKey(name),
        (held) => held && { ...held, settings, runs_as },
      );
      void readAgainAfterPublicationWrite(queryClient, name);
    },
    onError: (error) => {
      tellOnceGone({ error, scope: SCOPE, about: `save the settings of ${name}` });
    },
  });
  useFollowCopy(
    stored,
    () => changed || save.isPending,
    (copy) => {
      setDraft(copy);
      setBaseline(copy);
    },
  );

  return {
    draft,
    change: (patch) => {
      setDraft((current) => ({ ...current, ...patch }));
    },
    save: () => {
      save.mutate(draft);
    },
    isPending: save.isPending,
    saved: save.isSuccess && !changed,
    refusal: placeRefusal(
      save.error,
      refusedFieldFromError(save.error),
      Object.keys(settingsBody(draft, kind, showsRunsAs)),
    ),
  };
}
