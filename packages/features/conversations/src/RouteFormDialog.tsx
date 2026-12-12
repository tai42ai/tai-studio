/**
 * Create / edit a conversation route. `POST /api/conversations/{route_name}` is an
 * UPSERT, so this one dialog is both paths: with no `initial` it is the blank
 * create form; with an `initial` route it starts prefilled and saves back over it
 * (its `route_name` shown read-only, because the name IS the route's identity and
 * URL key).
 *
 * The route name, the target, the door and the execution key are authored by
 * `RouteBindingFields`, whose pickers choose each name from the deployment's own lists;
 * the rest of the route is authored through the SDK's `SchemaForm` over
 * `routeSettingsSchema`. The whole value is checked against the schema built from the
 * contract's published `ConversationRouteCreate` document (see `route-schema`), so the
 * document's constraints are refused in-form with each field's own text. What only the server checks (the residual callback-URL
 * rule, the overlap rule, the attach-check refusals a target's bind validator raises)
 * surfaces via `ErrorState`; a refusal naming the execution key or the target shows under
 * its picker while that picker is on screen. A tool target alone carries the five door-contract jq fields
 * (`start_expr`/`cancel_expr`/`resume_expr`/`extras_expr`/`reply_expr`), each a templated
 * text with `x-tai42-expression`; the host's ambient `ExpressionFieldContext` renders the
 * visual jq editor for its inline source.
 *
 * SHOWN ONCE: an `api`-door write mints a fresh `callback_secret` (every save
 * rotates it — the door is an upsert), returned in the reply exactly once and never
 * re-readable from any door. On such a success the dialog becomes a one-time reveal
 * of that secret in a `CopyField` under a loud caption, rather than closing; a
 * `channel` write carries no secret and closes straight away. Submit/error house
 * style follows the hooks `RegisterHookForm`.
 */
import {
  type ConversationRouteCreate,
  type ConversationRouteView,
  refusedFieldFromError,
} from '@tai42/api-client';
import {
  boundExecutionKey,
  Button,
  CopyField,
  Dialog,
  errorMessage,
  ErrorState,
  SchemaForm,
  type SchemaFormErrors,
  useApi,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, type SyntheticEvent, useMemo, useState } from 'react';

import { conversationRoutesKey } from './keys';
import { routeFormErrors } from './route-form-errors';
import {
  blankRouteValue,
  formValueToBody,
  routeFormSchema,
  type RouteFormValue,
  routeSettingsSchema,
  type RouteTargetKind,
  routeToFormValue,
} from './route-schema';
import { RouteBindingFields } from './RouteBindingFields';
import { useRoutePickers } from './use-route-pickers';

export interface RouteFormDialogProps {
  /** A route to edit; absent renders the blank create form. */
  readonly initial?: ConversationRouteView;
  /** Called on Cancel, any close gesture, and after a successful save is acknowledged. */
  readonly onClose: () => void;
  /** Told a refused save; the dialog shows it itself while it is open. */
  readonly onFailed: (failure: RouteSaveFailure) => void;
}

/** A save the server refused: the route it wrote, and how. */
export interface RouteSaveFailure {
  readonly error: unknown;
  readonly routeName: string;
}

/** The form field of the target picker; which picker it is follows the target kind. */
const TARGET_NAME_FIELD = 'target.target_name';

/** The form field of each request-body member a picker shows a refusal under. */
const MEMBER_FIELDS: Readonly<Record<string, string>> = {
  runs_as: 'runs_as',
  target_name: TARGET_NAME_FIELD,
};

/**
 * What the form shows of a submit's errors and its save's refusal: each under its field while
 * that field's control is on screen. Both are the latest submit's; a submit its own checks
 * block carries no refusal. A refusal naming no member, or one whose control is off
 * screen, shows under the form; a field error whose control is off screen is not shown, since
 * the next submit checks the value as it then stands.
 */
function placeSaveRefusal(
  error: unknown,
  errors: SchemaFormErrors | undefined,
  onScreen: (field: string) => boolean,
): { readonly errors: SchemaFormErrors | undefined; readonly general: string | null } {
  const shown =
    errors === undefined
      ? undefined
      : Object.fromEntries(Object.entries(errors).filter(([field]) => onScreen(field)));
  if (error === null) return { errors: shown, general: null };
  const member = refusedFieldFromError(error);
  const field =
    member !== null && Object.hasOwn(MEMBER_FIELDS, member) ? MEMBER_FIELDS[member] : undefined;
  return field === undefined || !onScreen(field)
    ? { errors: shown, general: errorMessage(error) }
    : { errors: { ...shown, [field]: errorMessage(error) }, general: null };
}

export function RouteFormDialog({ initial, onClose, onFailed }: RouteFormDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const editing = initial !== undefined;

  const pickers = useRoutePickers();
  const schema = useMemo(() => routeFormSchema(initial?.route_name), [initial?.route_name]);
  const [value, setValue] = useState<RouteFormValue>(() =>
    initial === undefined ? blankRouteValue() : routeToFormValue(initial),
  );
  const targetKind = value.target?.target_kind;
  const settingsSchema = useMemo(() => routeSettingsSchema(targetKind), [targetKind]);
  const [errors, setErrors] = useState<SchemaFormErrors | undefined>(undefined);
  // The target kind the last submit carried: its errors about the target name are that kind's.
  const [submittedKind, setSubmittedKind] = useState<RouteTargetKind | undefined>(undefined);
  // The api-door secret, held only here after a successful write (shown once).
  const [secret, setSecret] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (body: ConversationRouteCreate) => api.createOrReplaceConversationRoute(body),
    onSuccess: (written) => {
      void queryClient.invalidateQueries({ queryKey: conversationRoutesKey });
      if (written.callback_secret !== null) {
        // An api-door route: reveal the freshly-minted secret once, then close on Done.
        setSecret(written.callback_secret);
        return;
      }
      onClose();
    },
    onError: (error, body) => {
      onFailed({ error, routeName: body.route_name });
    },
  });

  const onSubmit = (event: SyntheticEvent): void => {
    event.preventDefault();
    // A submit starts with no verdict of an earlier save.
    mutation.reset();
    const submitted: RouteFormValue = {
      ...value,
      runs_as: boundExecutionKey(value.runs_as ?? '', pickers.binding),
    };
    const found: SchemaFormErrors = routeFormErrors(schema, submitted, editing);
    setErrors(found);
    setSubmittedKind(submitted.target?.target_kind);
    if (Object.keys(found).length > 0) return;
    mutation.mutate(formValueToBody(submitted));
  };

  const placed = placeSaveRefusal(
    mutation.error,
    errors,
    (field) => field !== TARGET_NAME_FIELD || targetKind === submittedKind,
  );

  const title =
    secret !== null ? 'Route saved' : editing ? `Edit route ${initial.route_name}` : 'Create route';

  return (
    <Dialog
      title={title}
      refreshNoun="this form"
      open
      // During the shown-once callback-secret reveal the secret cannot be
      // re-read, so light dismissal is disabled there — only the explicit Done
      // button closes it. The form phase stays an ordinary dismissable modal.
      dismissable={secret === null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {secret !== null ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}>
          <CopyField
            value={secret}
            label="Callback secret"
            caption="Shown once — store it now. The API door signs its delivery callbacks with this secret; saving the route again mints a new one."
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button type="button" variant="primary" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <form
          aria-label={editing ? 'Edit route' : 'Create route'}
          onSubmit={onSubmit}
          className="tai-stack"
        >
          <RouteBindingFields
            value={value}
            onChange={setValue}
            errors={placed.errors}
            fixedRouteName={initial?.route_name}
            pickers={pickers}
          />
          <SchemaForm
            schema={settingsSchema}
            value={value}
            onChange={(next) => {
              setValue(next as RouteFormValue);
            }}
            errors={placed.errors}
            idPrefix="route-form"
          />
          {placed.general === null ? null : <ErrorState message={placed.general} />}
          <div className="tai-dialog-actions">
            <Button type="button" onClick={onClose} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              pending={mutation.isPending}
              pendingLabel={editing ? 'Saving' : 'Creating'}
            >
              {editing ? 'Save changes' : 'Create route'}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
