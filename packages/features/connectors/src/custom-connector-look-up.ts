/**
 * The look-ups of a server's sign-in, one answer kept per address for as long as the dialog is
 * open. An address is asked once; one whose look-up failed is asked again when it is asked for.
 */
import { errorMessage, useApi } from '@tai42/studio-sdk';
import { useCallback, useState } from 'react';

import type { Found } from './custom-connector-draft';

export type LookUp =
  | { readonly status: 'looking' }
  | { readonly status: 'found'; readonly found: Found }
  | { readonly status: 'failed'; readonly message: string };

export interface LookUps {
  /** The look-up of `url`; `null` where none ran. */
  readonly of: (url: string) => LookUp | null;
  /** Looks `url` up where no answer stands for it. */
  readonly ask: (url: string) => void;
}

/** `known` is the answer an address has before the dialog asks anything: a record's own sign-in. */
export function useSignInLookUps(known: ReadonlyMap<string, LookUp>): LookUps {
  const api = useApi();
  const [answers, setAnswers] = useState(known);
  const keep = useCallback((url: string, answer: LookUp): void => {
    setAnswers((held) => new Map(held).set(url, answer));
  }, []);
  const of = (url: string): LookUp | null => answers.get(url) ?? null;
  return {
    of,
    ask: (url) => {
      const held = of(url);
      if (url === '' || (held !== null && held.status !== 'failed')) return;
      keep(url, { status: 'looking' });
      api.discoverConnector(url).then(
        ({ sign_in: signIn, name_hint: nameHint }) => {
          keep(url, { status: 'found', found: { signIn, nameHint } });
        },
        (error: unknown) => {
          keep(url, { status: 'failed', message: errorMessage(error) });
        },
      );
    },
  };
}

/** What stands of a look-up that found something; `null` for any other. */
export function foundOf(lookUp: LookUp | null): Found | null {
  return lookUp?.status === 'found' ? lookUp.found : null;
}
