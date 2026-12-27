/**
 * The view-model of the install / update window: the per-item base state, the
 * debounced live preview, the derived collision/public/env surfaces, and the body the
 * submit sends. The preview names the version the server picks, with its route items, the
 * base each stands at and its env.
 */
import type { MarketplaceInstallPreview } from '@tai42/api-client';
import { useMemo, useState } from 'react';

import { installEnvBands } from './install-env';
import { buildInstallExtras, type InstallExtras } from './install-mount';
import { useDebouncedValue } from './use-debounced-value';
import { type InstallPreviewState, useInstallPreview } from './use-install-preview';

/** How long after the last base keystroke the preview refetches. */
const PREVIEW_DEBOUNCE_MS = 250;

/** The inputs the window hands its view-model. */
export interface UseMountInstallProps {
  readonly refValue: string;
  readonly version: string | null;
  readonly verb: 'Install' | 'Update';
}

/** The preview on screen: the ready one, else the last ready one while a remap re-previews. */
function shownPreview(state: InstallPreviewState): MarketplaceInstallPreview | undefined {
  if (state.status === 'ready') return state.preview;
  if (state.status === 'loading') return state.previous ?? undefined;
  return undefined;
}

/** One item's base in the window: the one its field was filled with, and the one it holds. */
export interface BaseField {
  readonly name: string;
  readonly filled: string;
  readonly base: string;
}

/** The bases the fields were filled with, by item, and the answer they were read from. */
interface FilledBases {
  readonly answer: MarketplaceInstallPreview;
  readonly bases: Readonly<Record<string, string>>;
}

/**
 * The base each item's field is filled with: the one the last answered preview says the item
 * stands at. An item whose base was `asked` for is answered with that one, so it keeps the base
 * it had. A refused edit changes none. Empty until a preview is answered.
 */
function useFilledBases(
  state: InstallPreviewState,
  asked: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> {
  const [filled, setFilled] = useState<FilledBases | null>(null);
  if (state.status === 'ready' && filled?.answer !== state.preview) {
    const bases: Record<string, string> = {};
    for (const { item, base } of state.preview.items) {
      bases[item] = item in asked ? (filled?.bases[item] ?? base) : base;
    }
    setFilled({ answer: state.preview, bases });
  }
  return filled?.bases ?? {};
}

/** The bases as the operator edits them, and the preview of the version with them. */
function usePreviewedBases({ refValue, version }: UseMountInstallProps) {
  // Only the bases the operator changed: any other is the server's to fill, from the stored
  // mount or the declared default.
  const [edits, setEdits] = useState<Record<string, string>>({});

  // The serialized map is the debounce key: a stable string that only changes when a
  // base actually changes, so identity churn never re-previews.
  const editsKey = JSON.stringify(edits);
  const debouncedKey = useDebouncedValue(editsKey, PREVIEW_DEBOUNCE_MS);
  const asked = useMemo(() => JSON.parse(debouncedKey) as Record<string, string>, [debouncedKey]);
  const { state } = useInstallPreview({
    ref: refValue,
    version,
    ...(Object.keys(asked).length > 0 ? { route_mounts: asked } : {}),
  });

  const bases = useFilledBases(state, asked);
  const fields: BaseField[] = Object.entries(bases).map(([name, filled]) => ({
    name,
    filled,
    base: edits[name] ?? filled,
  }));
  const setBase = ({ name, filled }: BaseField, base: string): void => {
    setEdits((prev) => {
      const others = Object.entries(prev).filter(([other]) => other !== name);
      return Object.fromEntries(base === filled ? others : [...others, [name, base]]);
    });
  };
  /** Whether `state` is the answer to the bases as they stand. */
  const isCurrent = state.status === 'ready' && editsKey === debouncedKey;
  return { state, edits, fields, setBase, isCurrent };
}

/** The operator's acceptance of the preview's public routes: another list is not accepted. */
function useAcceptance(preview: MarketplaceInstallPreview | undefined) {
  const [acceptedList, setAcceptedList] = useState<string | null>(null);
  const publicRows = preview?.new_public_routes ?? [];
  const publicList = JSON.stringify(publicRows);
  return {
    publicRows,
    requiresAccept: preview?.requires_public_acceptance ?? false,
    accepted: acceptedList === publicList,
    setAccepted: (checked: boolean): void => {
      setAcceptedList(checked ? publicList : null);
    },
  };
}

/**
 * The env to collect: the preview's server-computed missing set, on INSTALL alone, since an
 * update that would add a required var is refused server-side.
 */
function useEnvToCollect(
  preview: MarketplaceInstallPreview | undefined,
  verb: UseMountInstallProps['verb'],
) {
  const [envValues, setEnvValues] = useState<Record<string, string>>({});
  // Only OPERATOR overrides live in state; each toggle's baseline is the derived band,
  // so a var starts secret iff the server marks it so.
  const [envSecretOverride, setEnvSecretOverride] = useState<Record<string, boolean>>({});
  const envToCollect = verb === 'Install' ? (preview?.missing_env ?? []) : [];
  const bands = installEnvBands(envToCollect, preview?.required_env ?? [], envSecretOverride);
  return {
    envToCollect,
    envValues,
    setEnvValues,
    setEnvSecretOverride,
    ...bands,
  };
}

export function useMountInstall(props: UseMountInstallProps) {
  const { state, edits, fields, setBase, isCurrent } = usePreviewedBases(props);
  const preview = shownPreview(state);
  const acceptance = useAcceptance(preview);
  const env = useEnvToCollect(preview, props.verb);
  const collisions = preview?.collisions ?? [];
  // Submit is blocked until the preview of the bases as they stand is there, with no
  // collision and any required public acceptance given — an unverified mount must
  // never be committed.
  const blocked =
    !isCurrent || collisions.length > 0 || (acceptance.requiresAccept && !acceptance.accepted);

  const extras = (): InstallExtras => {
    if (preview === undefined)
      throw new Error('The install has no preview to take its version from.');
    const routes = {
      route_mounts:
        props.verb === 'Update'
          ? edits
          : Object.fromEntries(fields.map(({ name, base }) => [name, base])),
      accept_public_routes: acceptance.accepted,
    };
    return buildInstallExtras(
      preview.version,
      preview.items.length > 0 ? routes : null,
      env.envToCollect,
      env.envValues,
      env.secretMap,
    );
  };

  return {
    ...acceptance,
    ...env,
    fields,
    setBase,
    preview,
    isLoading: state.status === 'loading',
    previewError: state.status === 'failed' ? state.error : null,
    collisions,
    blocked,
    extras,
  };
}

export type MountInstallModel = ReturnType<typeof useMountInstall>;
