import type { servedConstants } from '@tai42/api-client';

/** The most choices drawn as a radio group; a longer list draws as a dropdown. The type is the
 * platform's served value, so a copy that differs from it does not compile. */
export const RADIO_OPTION_THRESHOLD: (typeof servedConstants)['RADIO_OPTION_THRESHOLD'] = 5;
