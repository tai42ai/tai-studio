/**
 * The route form's binding fields, in order: the route name, the target (its kind and
 * the agent, tool or session it runs), the door (a channel and the address on it, or a callback
 * URL) and the execution key. Each name is picked from the deployment's own list through
 * the SDK pickers (the target's through the shared `TargetFields`), which draw the read's
 * loading, empty, refused and failed states and flag a stored value the list does not
 * hold. The rest of the route is the dialog's schema-driven settings form.
 */
import {
  channelIdentityHint,
  ChannelPicker,
  ExecutionKeyPicker,
  Field,
  isForbiddenError,
  type SchemaFormErrors,
  Select,
  TextInput,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import {
  CALLBACK_URL_DESCRIPTION,
  ROUTE_NAME_DESCRIPTION,
  type RouteFormValue,
} from './route-schema';
import { TargetFields, type TargetKind } from './TargetFields';
import type { RoutePickers } from './use-route-pickers';

export interface RouteBindingFieldsProps {
  readonly value: RouteFormValue;
  readonly onChange: (next: RouteFormValue) => void;
  readonly errors: SchemaFormErrors | undefined;
  /** The stored route's name when editing (shown read-only), else `undefined`. */
  readonly fixedRouteName: string | undefined;
  readonly pickers: RoutePickers;
}

const TARGET_DESCRIPTION = {
  agent: 'Each turn runs this agent as a threaded conversation.',
  tool: 'Each message dispatches this tool on its own, with no thread memory.',
  session: 'Each message reaches one of your open sessions.',
  none: 'What an inbound turn on this route runs.',
} as const;

const ROUTE_TARGET_KINDS: readonly TargetKind[] = ['agent', 'tool', 'session'];

const DOOR_DESCRIPTION =
  'Where messages arrive and how the answer goes back: a channel answers on its own medium; the API door answers to a callback URL, or the caller polls.';

const IDENTITY_FALLBACK = 'The address on this channel that clients message.';

/** The "Our identity" description: the picked channel's declared hint, or why there is none. */
export function ourIdentityDescription(
  channels: RoutePickers['channels'],
  channel: string,
): string {
  if (channel === '') return 'Pick a channel to see what to enter here.';
  if (channels.isError && isForbiddenError(channels.error)) {
    return `${IDENTITY_FALLBACK} This session cannot read the channel list, so no hint is shown.`;
  }
  if (channels.isLoadingError)
    return `${IDENTITY_FALLBACK} The channel's hint could not be loaded.`;
  if (channels.data === undefined) return "Loading this channel's hint…";
  const hint = channelIdentityHint(channels.data, channel);
  if (hint === undefined)
    return `${IDENTITY_FALLBACK} This channel is not installed, so it offers no hint.`;
  return hint ?? IDENTITY_FALLBACK;
}

function RouteNameField({
  value,
  onChange,
  errors,
  fixedRouteName,
}: Omit<RouteBindingFieldsProps, 'pickers'>): ReactNode {
  if (fixedRouteName !== undefined) {
    return (
      <Field label="Route name">
        <TextInput value={fixedRouteName} disabled readOnly />
      </Field>
    );
  }
  return (
    <Field label="Route name" description={ROUTE_NAME_DESCRIPTION} error={errors?.route_name}>
      <TextInput
        value={value.route_name ?? ''}
        onChange={(event) => {
          onChange({ ...value, route_name: event.target.value });
        }}
      />
    </Field>
  );
}

function DoorFields({
  value,
  onChange,
  errors,
  pickers,
}: Omit<RouteBindingFieldsProps, 'fixedRouteName'>): ReactNode {
  const delivery = value.delivery ?? {};
  const setDelivery = (next: NonNullable<RouteFormValue['delivery']>): void => {
    onChange({ ...value, delivery: next });
  };
  return (
    <Field group label="Door" description={DOOR_DESCRIPTION}>
      <Field label="Door" error={errors?.delivery}>
        <Select
          value={delivery.door ?? ''}
          placeholder="Select a door"
          options={[
            { value: 'channel', label: 'Channel' },
            { value: 'api', label: 'API' },
          ]}
          onValueChange={(next) => {
            if (next !== 'channel' && next !== 'api') return;
            setDelivery({ door: next });
          }}
        />
      </Field>
      {delivery.door === 'channel' ? (
        <>
          <ChannelPicker
            query={pickers.channels}
            value={delivery.channel ?? ''}
            onValueChange={(next) => {
              setDelivery({ ...delivery, channel: next });
            }}
            error={errors?.['delivery.channel']}
          />
          <Field
            label="Our identity"
            description={ourIdentityDescription(pickers.channels, delivery.channel ?? '')}
            error={errors?.['delivery.our_identity']}
          >
            <TextInput
              value={delivery.our_identity ?? ''}
              onChange={(event) => {
                setDelivery({ ...delivery, our_identity: event.target.value });
              }}
            />
          </Field>
        </>
      ) : null}
      {delivery.door === 'api' ? (
        <Field
          label="Callback URL"
          description={CALLBACK_URL_DESCRIPTION}
          error={errors?.['delivery.callback_url']}
        >
          <TextInput
            value={delivery.callback_url ?? ''}
            onChange={(event) => {
              setDelivery({ ...delivery, callback_url: event.target.value });
            }}
          />
        </Field>
      ) : null}
    </Field>
  );
}

export function RouteBindingFields(props: RouteBindingFieldsProps): ReactNode {
  const { value, onChange, errors, pickers } = props;
  useRegisterRefreshableRead(pickers.toolTags);
  useRegisterRefreshableRead({
    isRefetchError: pickers.channels.isRefetchError && !isForbiddenError(pickers.channels.error),
    error: pickers.channels.error,
    refetch: pickers.channels.refetch,
  });
  return (
    <>
      <RouteNameField
        value={value}
        onChange={onChange}
        errors={errors}
        fixedRouteName={props.fixedRouteName}
      />
      <TargetFields
        value={value.target ?? {}}
        onChange={(next) => {
          onChange({ ...value, target: next });
        }}
        description={TARGET_DESCRIPTION[value.target?.target_kind ?? 'none']}
        kindError={errors?.target}
        nameError={errors?.['target.target_name']}
        pickers={pickers}
        kinds={ROUTE_TARGET_KINDS}
      />
      <DoorFields value={value} onChange={onChange} errors={errors} pickers={pickers} />
      <ExecutionKeyPicker
        query={pickers.keys}
        binding={pickers.binding}
        value={value.runs_as ?? ''}
        onValueChange={(next) => {
          onChange({ ...value, runs_as: next });
        }}
        error={errors?.runs_as}
        recordKind="route"
      />
    </>
  );
}
