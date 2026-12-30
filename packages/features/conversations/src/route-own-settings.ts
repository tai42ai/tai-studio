/**
 * The route form's own settings: the values a route sets over the installation's, each
 * blank where the installation's stands, and the mappers between the form's fields and the
 * wire body.
 */
import type { ConversationRouteView } from '@tai42/api-client';
import type { JsonSchema } from '@tai42/studio-sdk';

import { API_VARIANT, documentConstraints } from './route-document';

/** The route's own settings, in the order the form draws them. */
const OWN_SETTINGS = [
  {
    name: 'turns_per_hour_override',
    title: 'Turns-per-hour override',
    description:
      "A positive per-hour turn rate for this route's per-address buckets, or blank for the global rate.",
  },
  {
    name: 'answer_retention_ttl_seconds',
    title: 'Answer retention (seconds)',
    description:
      'How long a finished answer record of this route is kept, or blank for the global value.',
  },
  {
    name: 'sync_wait_max_seconds',
    title: 'Longest inline wait (seconds)',
    description:
      'The longest a request on this route may wait for its answer before it gets a 202, or blank for the global value.',
  },
  {
    name: 'working_signal_max_seconds',
    title: 'Typing indicator limit (seconds)',
    description:
      'The longest stretch the typing indicator is shown on this route while a reply is prepared; 0 turns it off. Blank uses the global value.',
  },
  {
    name: 'max_outbound_chunks',
    title: 'Messages per answer',
    description:
      'The most channel messages one answer on this route may be split into; a longer answer is refused. Blank uses the global value.',
  },
  {
    name: 'pair_code_ttl_seconds',
    title: 'Pairing code lifetime (seconds)',
    description:
      'How long a pairing code made on this route stays valid, or blank for the global value.',
  },
  {
    name: 'owed_greeting_ttl_seconds',
    title: 'Greeting wait (seconds)',
    description:
      'How long a first-contact greeting without a pairing code waits for the first reply to carry it, or blank for the global value.',
  },
] as const;

/** The name of a route's own setting. */
type OwnSettingName = (typeof OWN_SETTINGS)[number]['name'];

/** The form's own-settings fields; an unset one is absent. */
export type OwnSettingsValue = Partial<Record<OwnSettingName, number>>;

/** The own settings' properties: each an optional number under the document's constraints. */
export function ownSettingsProperties(): Record<OwnSettingName, JsonSchema> {
  return Object.fromEntries(
    OWN_SETTINGS.map(({ name, title, description }) => [
      name,
      { ...documentConstraints(API_VARIANT.properties[name]), title, description },
    ]),
  ) as Record<OwnSettingName, JsonSchema>;
}

/** The own settings prefilled from a stored route: its set ones only. */
export function ownSettingsValue(route: ConversationRouteView): OwnSettingsValue {
  const value: OwnSettingsValue = {};
  for (const { name } of OWN_SETTINGS) {
    const stored = route[name];
    if (stored !== null) value[name] = stored;
  }
  return value;
}

/** The own settings' wire fields, an unset one sent as `null`. */
export function ownSettingsBody(value: OwnSettingsValue): Record<OwnSettingName, number | null> {
  return Object.fromEntries(OWN_SETTINGS.map(({ name }) => [name, value[name] ?? null])) as Record<
    OwnSettingName,
    number | null
  >;
}
