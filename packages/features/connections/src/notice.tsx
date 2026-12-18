/**
 * Inline connector states rendered as banners.
 *
 * {@link Notice} is a small dismissible banner for a finished sign-in or connect: the
 * {@link OAuthNotice} of one that made no connection, or the {@link SuccessNotice} of one that did.
 * {@link ConnectorRefusalNotice} is the muted, named-actionable surface for a 501
 * connector refusal (`OFF is a state, not an error`): the connection store being
 * unconfigured, or a connector's sign-in having no client to sign in with.
 *
 * Every message is rendered as TEXT (JSX children) — never as HTML — so a provider-
 * or server-supplied string can carry no markup sink.
 */
import {
  Button,
  EmptyState,
  FailedReplyOutcome,
  FeatureDisabled,
  featureDisabledMessage,
} from '@tai42/studio-sdk';
import type { CSSProperties, ReactNode } from 'react';

import type { OAuthNotice } from './oauth';

interface NoticePalette {
  readonly border: string;
  readonly fg: string;
  readonly role: 'status' | 'alert';
}

/** A finished connect, under its connector's own headline. */
interface SuccessNotice {
  readonly kind: 'success';
  readonly title: string;
  readonly message: string;
}

const PALETTE: Record<(OAuthNotice | SuccessNotice)['kind'], NoticePalette> = {
  success: {
    border: 'var(--tai-color-ok-text)',
    fg: 'var(--tai-color-ok-text)',
    role: 'status',
  },
  failed: {
    border: 'var(--tai-color-err-text)',
    fg: 'var(--tai-color-err-text)',
    role: 'alert',
  },
  cancelled: {
    border: 'var(--tai-color-border)',
    fg: 'var(--tai-color-text-muted)',
    role: 'status',
  },
  error: {
    border: 'var(--tai-color-err-text)',
    fg: 'var(--tai-color-err-text)',
    role: 'alert',
  },
};

const FAILURE_TITLE: Record<OAuthNotice['kind'], string> = {
  failed: 'Sign-in failed',
  cancelled: 'Sign-in cancelled',
  error: 'Something went wrong',
};

type NoticeProps = {
  readonly onDismiss: () => void;
} & (
  | {
      readonly notice: OAuthNotice;
      /** The write the report of a failed completion names as its scope. */
      readonly scope: string;
    }
  | {
      /** A success has no failed completion, so it has no report to name. */
      readonly notice: SuccessNotice;
      readonly scope?: undefined;
    }
);

export function Notice({ notice, onDismiss, scope }: NoticeProps): ReactNode {
  const palette = PALETTE[notice.kind];
  const title = notice.kind === 'success' ? notice.title : FAILURE_TITLE[notice.kind];
  const style: CSSProperties = {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 'var(--tai-space-4)',
    padding: 'var(--tai-space-3) var(--tai-space-4)',
    border: `1px solid ${palette.border}`,
    borderRadius: 'var(--tai-radius-md)',
    color: 'var(--tai-color-text)',
    fontSize: 'var(--tai-text-md)',
    fontFamily: 'var(--tai-font-sans)',
  };
  return (
    <div role={palette.role} data-kind={notice.kind} style={style}>
      <div>
        <strong style={{ color: palette.fg }}>{title}</strong>
        <p style={{ margin: 'var(--tai-space-1) 0 0', whiteSpace: 'pre-wrap' }}>{notice.message}</p>
        {scope !== undefined && notice.kind === 'error' && notice.cause !== undefined ? (
          <FailedReplyOutcome error={notice.cause} scope={scope} />
        ) : null}
      </div>
      <Button onClick={onDismiss} aria-label="Dismiss notice">
        Dismiss
      </Button>
    </div>
  );
}

// The machine-readable `code`s the skeleton's named 501 refusals carry. The store
// code names the whole feature being off; the client code names a connector whose
// sign-in has no client to sign in with.
const STORE_NOT_CONFIGURED_CODE = 'connectors-not-configured';
const CLIENT_CREDENTIALS_REQUIRED_CODE = 'connector-client-credentials-required';

/** A classified connector refusal — the muted OFF states, distinct from real errors. */
export type ConnectorRefusal =
  | { readonly kind: 'store-off'; readonly message: string }
  | { readonly kind: 'client-required'; readonly message: string };

/**
 * Classify a mutation error as a named 501 connector refusal, or `null` when it is a
 * genuine error (validation, upstream, 5xx) that belongs in a loud ErrorState. Duck-
 * types the error's `status` / `code` / `message` so it needs no `instanceof`.
 *
 * The missing client is checked before the store code, then a bare 501 with no
 * specific code falls back to the whole-feature-off state.
 */
export function readConnectorRefusal(error: unknown): ConnectorRefusal | null {
  if (typeof error !== 'object' || error === null) return null;
  const { status, code, message } = error as {
    status?: unknown;
    code?: unknown;
    message?: unknown;
  };
  if (code === CLIENT_CREDENTIALS_REQUIRED_CODE) {
    return {
      kind: 'client-required',
      message:
        typeof message === 'string' && message !== ''
          ? message
          : 'This connector has no client to sign in with.',
    };
  }
  if (code === STORE_NOT_CONFIGURED_CODE || status === 501) {
    return { kind: 'store-off', message: featureDisabledMessage(error) };
  }
  return null;
}

/**
 * The muted, honest surface for a {@link ConnectorRefusal}. Every case surfaces the
 * server's own actionable message (which names the missing configuration) — the
 * store-off case through the shared {@link FeatureDisabled} note, the other as a
 * muted empty state — never a loud red alert, because a capability the deployment
 * has not provided is a state, not a malfunction.
 */
export function ConnectorRefusalNotice({ refusal }: { refusal: ConnectorRefusal }): ReactNode {
  if (refusal.kind === 'store-off') {
    return <FeatureDisabled feature="Connections" message={refusal.message} />;
  }
  return (
    <div data-testid="connector-client-required">
      <EmptyState
        title="This connector has no client to sign in with"
        description={refusal.message}
      />
    </div>
  );
}
