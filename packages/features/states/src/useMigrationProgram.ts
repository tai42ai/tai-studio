/**
 * The migration program of one schema change, and the refusal its last attempt got. Every
 * surface that changes a state's schema runs its write through {@link MigrationProgram.run}
 * and shows {@link MigrationProgramSection}.
 */
import type { StateMigrationBody, StateMigrationRefusal } from '@tai42/api-client';
import { errorMessage, useApi } from '@tai42/studio-sdk';
import { useState } from 'react';

export interface MigrationProgram {
  readonly program: string;
  readonly setProgram: (next: string) => void;
  readonly open: boolean;
  readonly setOpen: (next: boolean) => void;
  /** The last attempt's migration refusal, with the server's message; `null` when it got none. */
  readonly refused: { readonly refusal: StateMigrationRefusal; readonly message: string } | null;
  /**
   * Run the write with the typed program, or with none when the field is blank. A write that
   * lands clears the program it ran: the next change needs its own. A migration refusal is held in
   * `refused` and opens the section. Every failure is rethrown.
   */
  readonly run: <T>(write: (migration: StateMigrationBody | undefined) => Promise<T>) => Promise<T>;
}

export function useMigrationProgram(): MigrationProgram {
  const api = useApi();
  const [program, setProgram] = useState('');
  const [open, setOpen] = useState(false);
  const [refused, setRefused] = useState<MigrationProgram['refused']>(null);

  const run: MigrationProgram['run'] = async (write) => {
    setRefused(null);
    try {
      const saved = await write(program.trim() === '' ? undefined : { program });
      // A program typed on while the write ran is the next change's.
      setProgram((current) => (current === program ? '' : current));
      return saved;
    } catch (error) {
      const refusal = api.stateMigrationRefusalFromError(error);
      if (refusal !== null) {
        setRefused({ refusal, message: errorMessage(error) });
        setOpen(true);
      }
      throw error;
    }
  };

  return { program, setProgram, open, setOpen, refused, run };
}
