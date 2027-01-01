/**
 * The cards of a publication's page. Address, Target, App and Tools edit one draft that "Save
 * settings" sends whole; a caller who may not save reads it. An owner's act shows where the
 * caller's access reaches it.
 */
import { apiRoutes, type Publication, type PublishingFacts } from '@tai42/api-client';
import {
  Button,
  coversOwnerAct,
  ErrorState,
  isContentKind,
  OutsideAccessNote,
  ownsRecord,
  refusalUnder,
  useCapabilities,
  useExecutionKeyBinding,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { type ReactNode, useEffect, useId, useRef } from 'react';

import { AddressCard } from './AddressCard';
import { AppCard } from './AppCard';
import { PageCard } from './PageCard';
import type { PublicationAct } from './PublicationActDialog';
import { SharingCard } from './SharingCard';
import { TargetCard } from './TargetCard';
import { ToolsCard } from './ToolsCard';
import { type PublicationSettingsForm, usePublicationSettings } from './use-publication-settings';
import { VersionsCard } from './VersionsCard';

export interface PublicationCardsProps {
  readonly publication: Publication;
  readonly publishing: PublishingFacts;
  /** The page is moving to the publication's new name, the draft with it. */
  readonly moving: boolean;
  readonly onAct: (act: PublicationAct['act']) => void;
  readonly lineEnds: WriteLineEnds;
}

/** Why the settings are only read, or `null` where the caller may save them. */
function readOnlyLineOf(owned: boolean, canSave: boolean): string | null {
  if (canSave) return null;
  return owned
    ? 'Saving these settings is outside your access — it needs write access to publications.'
    : 'Shared with you. Only its owner can change this publication.';
}

/** The save at the foot of the fields, with what came of it. */
function SaveSettings({
  formId,
  form: { save, isPending, saved, refusal },
}: {
  readonly formId: string;
  readonly form: PublicationSettingsForm;
}): ReactNode {
  return (
    <form
      id={formId}
      className="tai-stack tai-stack-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!isPending) save();
      }}
    >
      <div className="tai-row">
        <Button type="submit" variant="primary" pending={isPending} pendingLabel="Saving">
          Save settings
        </Button>
        {saved ? (
          <p role="status" style={{ margin: 0 }}>
            Saved.
          </p>
        ) : null}
      </div>
      {refusal?.member === null ? <ErrorState message={refusal.message} /> : null}
    </form>
  );
}

export function PublicationCards({
  publication,
  publishing,
  moving,
  onAct,
  lineEnds,
}: PublicationCardsProps): ReactNode {
  const { name, kind, owner } = publication;
  const { state } = useCapabilities();
  const binding = useExecutionKeyBinding();
  const formId = useId();
  const cardsRef = useRef<HTMLDivElement>(null);

  const actOf = (
    act: PublicationAct['act'],
    route: Parameters<typeof coversOwnerAct>[2],
  ): (() => void) | undefined =>
    coversOwnerAct(state, owner, route)
      ? () => {
          onAct(act);
        }
      : undefined;
  const onRename = actOf('rename', apiRoutes.post_api_publications_name_rename);
  const onShare = actOf('share', apiRoutes.post_api_publications_name_share);
  const onDelete = actOf('delete', apiRoutes.delete_api_publications_name);
  const canSave = coversOwnerAct(state, owner, apiRoutes.put_api_publications_name_settings);
  const readOnlyLine = readOnlyLineOf(ownsRecord(state, owner), canSave);

  const showsRunsAs = canSave && binding.mode === 'checked';
  const form = usePublicationSettings({ publication, showsRunsAs, moving, lineEnds });
  const { draft, change, refusal } = form;
  const locked = !canSave || form.isPending;

  const refusedMember = refusal?.member;
  useEffect(() => {
    if (refusedMember == null) return;
    cardsRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [refusedMember]);

  return (
    <div ref={cardsRef} className="tai-stack">
      {readOnlyLine === null ? null : <OutsideAccessNote>{readOnlyLine}</OutsideAccessNote>}
      <AddressCard
        name={name}
        address={publication.address}
        publishDomain={publishing.domain}
        domain={draft.domain}
        onDomainChange={(domain) => {
          change({ domain });
        }}
        savedDomain={form.saved ? publication.settings.domain : null}
        error={refusalUnder(refusal, 'domain')}
        readOnly={locked}
        formId={formId}
        onRename={onRename}
      />
      {isContentKind(kind) ? (
        <VersionsCard publication={publication} lineEnds={lineEnds} />
      ) : (
        <TargetCard
          help={publishing.kinds.find((pageKind) => pageKind.name === kind)?.target_help}
          target={draft.target}
          onTargetChange={(target) => {
            change({ target });
          }}
          error={refusalUnder(refusal, 'target')}
          readOnly={locked}
          formId={formId}
        />
      )}
      {kind === 'app' ? (
        <AppCard
          name={name}
          sandboxProfile={draft.sandboxProfile}
          onSandboxProfileChange={(sandboxProfile) => {
            change({ sandboxProfile });
          }}
          error={refusalUnder(refusal, 'sandbox_profile')}
          disabled={locked}
        />
      ) : null}
      <ToolsCard
        tools={draft.tools}
        onToolsChange={(tools) => {
          change({ tools });
        }}
        error={refusalUnder(refusal, 'tools')}
        disabled={locked}
        runsAs={
          showsRunsAs
            ? {
                value: draft.runsAs,
                onChange: (runsAs) => {
                  change({ runsAs });
                },
                error: refusalUnder(refusal, 'runs_as'),
                paused: publication.runs_as === null,
              }
            : undefined
        }
      />
      {canSave ? <SaveSettings formId={formId} form={form} /> : null}
      {onShare === undefined ? null : <SharingCard onShare={onShare} />}
      {onDelete === undefined ? null : (
        <PageCard title="Delete">
          <div>
            <Button type="button" variant="danger" onClick={onDelete}>
              Delete…
            </Button>
          </div>
        </PageCard>
      )}
    </div>
  );
}
