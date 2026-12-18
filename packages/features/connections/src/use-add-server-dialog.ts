/**
 * The "Add MCP server" dialog's view model: the address and its look-up, then the fields
 * the look-up fills and the install from the address.
 */
import type { MarketplaceInstallBody } from '@tai42/api-client';
import { installedMarketplacePluginsKey, readAgain, useApi } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import {
  addressError,
  type DiscoveredServer,
  type DraftErrors,
  draftErrors,
  draftOf,
  installBodyOf,
  type ServerDraft,
} from './add-server-model';
import { CONNECTIONS_KEY, CONNECTORS_KEY } from './keys';
import { reloadOutcome } from './reload-outcome';

const NO_ERRORS: DraftErrors = { identifier: null, name: null };

/** Step 1: the address, its own check and the look-up. */
function useAddressStep(onFound: (found: DiscoveredServer) => void) {
  const api = useApi();
  const [address, setAddress] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const lookUp = useMutation({
    mutationFn: (url: string) => api.lookUpMarketplaceAddress(url),
  });
  return {
    address,
    change: (next: string): void => {
      setAddress(next);
      lookUp.reset();
    },
    fieldError: submitted ? addressError(address) : null,
    refusal: lookUp.error,
    pending: lookUp.isPending,
    submit: (): void => {
      setSubmitted(true);
      if (lookUp.isPending || addressError(address) !== null) return;
      lookUp.mutate(address.trim(), { onSuccess: onFound });
    },
  };
}

/** Step 2: the fields and the install. */
function useDetailsStep(found: DiscoveredServer | null, onClose: () => void) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<ServerDraft>({ identifier: '', name: '', scopes: '' });
  const [submitted, setSubmitted] = useState(false);
  const add = useMutation({
    mutationFn: (body: MarketplaceInstallBody) => api.installMarketplacePlugin(body),
    onSuccess: () => {
      void readAgain(queryClient, CONNECTORS_KEY);
      void readAgain(queryClient, CONNECTIONS_KEY);
      void readAgain(queryClient, installedMarketplacePluginsKey);
    },
  });
  const errors = draftErrors(draft);
  return {
    draft,
    edit: (change: Partial<ServerDraft>): void => {
      setDraft((now) => ({ ...now, ...change }));
    },
    errors: submitted ? errors : NO_ERRORS,
    refusal: add.error,
    pending: add.isPending,
    /** The install's receipt, once the server is added. */
    receipt: add.data ?? null,
    fill: (next: DiscoveredServer): void => {
      setDraft(draftOf(next));
      setSubmitted(false);
      add.reset();
    },
    submit: (): void => {
      setSubmitted(true);
      if (found === null || add.isPending) return;
      if (errors.identifier !== null || errors.name !== null) return;
      add.mutate(installBodyOf(found.url, draft), {
        onSuccess: ({ reload }) => {
          if (found.automatic_client && reloadOutcome(reload).settled) onClose();
        },
      });
    },
  };
}

export type AddressStepModel = ReturnType<typeof useAddressStep>;
export type DetailsStepModel = ReturnType<typeof useDetailsStep>;

export function useAddServerDialog(onClose: () => void) {
  const [found, setFound] = useState<DiscoveredServer | null>(null);
  const details = useDetailsStep(found, onClose);
  const address = useAddressStep((next) => {
    setFound(next);
    details.fill(next);
  });
  return {
    /** What the look-up found; null while the address is being given. */
    found,
    address,
    details,
    changeAddress: (): void => {
      setFound(null);
    },
    pending: address.pending || details.pending,
  };
}
