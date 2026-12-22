import { servedConstants } from '@tai42/api-client';

const PERSON_KIND = servedConstants.PERSON_KIND;

/** What a declaration's subject kinds are; a state that serves persons says whose ids its keys are. */
export function subjectKindsDescription(kinds: readonly string[]): string {
  return kinds.includes(PERSON_KIND)
    ? 'Keys are person ids from the conversations identity store.'
    : 'The subject families this state serves.';
}
