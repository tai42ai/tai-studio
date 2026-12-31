/**
 * The consent page: a signed-in person lets an app connect as them, or refuses it. It reads
 * the sign-in request its URL names, posts the decision, and sends the browser to the address
 * the decision answers. A signed-out person goes to `/login`, which returns here.
 */
import { ApiError, type SignInRequest } from '@tai42/api-client';
import {
  Button,
  errorMessage,
  ErrorState,
  isForbiddenError,
  useApi,
  useAuth,
} from '@tai42/studio-sdk';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useRouter } from '@tanstack/react-router';
import { type CSSProperties, type ReactNode, useEffect } from 'react';

import { CardPage } from './card-page';
import { errorStyle } from './login-methods';
import { useSignOut } from './use-sign-out';

type Decision = 'approve' | 'deny';

// The app names itself, so its name may be one word longer than the card.
const headingStyle: CSSProperties = {
  margin: 'var(--tai-space-4) 0 var(--tai-space-3)',
  overflowWrap: 'anywhere',
};
const textStyle: CSSProperties = { margin: 'var(--tai-space-3) 0 0', overflowWrap: 'anywhere' };
const actionsStyle: CSSProperties = { marginTop: 'var(--tai-space-5)' };

export function AuthorizePage({ request }: { request?: string }): ReactNode {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const router = useRouter();

  useEffect(() => {
    if (isAuthenticated) return;
    const { href } = router.buildLocation({ to: '/authorize', search: { request } });
    void navigate({ to: '/login', search: { redirect: href }, replace: true });
  }, [isAuthenticated, navigate, request, router]);

  if (!isAuthenticated) return null;
  return (
    <CardPage>
      {request === undefined ? <RequestEnded /> : <RequestConsent requestId={request} />}
    </CardPage>
  );
}

function RequestConsent({ requestId }: { requestId: string }): ReactNode {
  const api = useApi();
  const request = useQuery({
    queryKey: ['sign-in-request', requestId],
    queryFn: () => api.getSignInRequest(requestId),
    // A decided request answers 404, which would replace the page while the browser leaves it.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const decide = useMutation({
    mutationFn: (decision: Decision) =>
      decision === 'approve'
        ? api.approveSignInRequest(requestId)
        : api.denySignInRequest(requestId),
    onSuccess: ({ redirect_to }) => {
      globalThis.location.assign(redirect_to);
    },
  });

  const error = decide.error ?? request.error;
  if (error instanceof ApiError && error.status === 404) return <RequestEnded />;
  if (isForbiddenError(error)) return <SignInRefused message={errorMessage(error)} />;
  if (request.isPending) return <Waiting>Loading the sign-in request…</Waiting>;
  if (request.isError) {
    return (
      <>
        <h1 style={headingStyle}>Authorize</h1>
        <ErrorState
          message={errorMessage(request.error)}
          onRetry={() => {
            void request.refetch();
          }}
        />
      </>
    );
  }
  if (decide.isSuccess) return <Waiting>Returning to {request.data.client_name}…</Waiting>;
  return (
    <ConsentQuestion
      request={request.data}
      deciding={decide.isPending ? decide.variables : null}
      failure={decide.isError ? errorMessage(decide.error) : null}
      onDecide={decide.mutate}
    />
  );
}

function ConsentQuestion({
  request,
  deciding,
  failure,
  onDecide,
}: {
  request: SignInRequest;
  /** The decision on its way to the server, or `null`. */
  deciding: Decision | null;
  /** Why the last decision did not reach an answer, or `null`. */
  failure: string | null;
  onDecide: (decision: Decision) => void;
}): ReactNode {
  return (
    <>
      <h1 style={headingStyle}>Authorize {request.client_name}</h1>
      <p style={textStyle}>{request.client_name} wants to connect to this deployment as you.</p>
      <p style={textStyle}>
        It will use the endpoint {new URL(request.resource).pathname}. After you authorize, your
        browser returns to {request.redirect_host}.
      </p>
      {failure === null ? null : (
        <ErrorState message={failure} style={{ marginTop: 'var(--tai-space-4)' }} />
      )}
      <div className="tai-row" style={actionsStyle}>
        <Button
          type="button"
          variant="primary"
          pending={deciding === 'approve'}
          pendingLabel="Authorizing"
          disabled={deciding === 'deny'}
          onClick={() => {
            onDecide('approve');
          }}
        >
          Authorize
        </Button>
        <Button
          type="button"
          variant="secondary"
          pending={deciding === 'deny'}
          pendingLabel="Cancelling"
          disabled={deciding === 'approve'}
          onClick={() => {
            onDecide('deny');
          }}
        >
          Cancel
        </Button>
      </div>
    </>
  );
}

function Waiting({ children }: { children: ReactNode }): ReactNode {
  return (
    <p role="status" style={textStyle}>
      {children}
    </p>
  );
}

function RequestEnded(): ReactNode {
  return (
    <>
      <h1 style={headingStyle}>This sign-in request has ended</h1>
      <p style={textStyle}>
        It expired or was already answered. Go back to the app and sign in again.
      </p>
      <div style={actionsStyle}>
        <Link to="/" className="tai-btn tai-btn-secondary">
          Go to the Studio
        </Link>
      </div>
    </>
  );
}

function SignInRefused({ message }: { message: string }): ReactNode {
  const signOut = useSignOut();
  return (
    <>
      <h1 style={headingStyle}>You can&apos;t authorize apps with this sign-in</h1>
      <p role="alert" style={errorStyle}>
        {message}
      </p>
      <p style={textStyle}>Sign out, then sign in with an account that may use this deployment.</p>
      <div style={actionsStyle}>
        <Button type="button" variant="secondary" onClick={signOut}>
          Sign out
        </Button>
      </div>
    </>
  );
}
