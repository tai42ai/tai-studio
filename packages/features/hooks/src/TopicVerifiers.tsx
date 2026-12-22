/**
 * Display of the per-topic verifier bindings the `/api/hooks` response carries, with
 * a per-topic UNBIND control where the caller may unbind. Each row shows the topic and the verifier bound to it;
 * the config's KEYS are listed (they never hold secret values, only a `secret_env`
 * name), never its values. Renders nothing when no topic has a bound verifier.
 *
 * Unbind runs behind a confirm dialog (the consequence is stated plainly: an unbound
 * topic's ingress is OPEN/unauthenticated) that calls `api.deleteTopicVerifier`;
 * success invalidates the whole hooks list. A 404 surfaces loudly — never swallowed.
 */
import { apiRoutes } from '@tai42/api-client';
import {
  Badge,
  Button,
  ConfirmDialog,
  useApi,
  useCanWrite,
  useOpenDialog,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { HOOKS_KEY_ROOT } from './keys';

/** A topic's bound verifier plus its config (a `secret_env` name, never a secret). */
export interface TopicVerifier {
  readonly verifier: string;
  readonly config: Record<string, unknown>;
}

const UNBIND_SCOPE = 'unbind topic verifier';

function UnbindVerifierDialog({
  topic,
  onFailed,
  onClose,
}: {
  readonly topic: string;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const unbind = useMutation({
    mutationFn: () => api.deleteTopicVerifier(topic),
    onSuccess: () => {
      onClose();
      void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] === HOOKS_KEY_ROOT });
    },
    onError: (error) => {
      onFailed({ error, scope: UNBIND_SCOPE, about: `unbind the verifier from ${topic}` });
    },
  });
  return (
    <ConfirmDialog
      title="Unbind topic verifier"
      confirmLabel="Unbind verifier"
      pendingLabel="Unbinding"
      onConfirm={() => {
        unbind.mutate();
      }}
      onClose={onClose}
      isPending={unbind.isPending}
      failure={{ error: unbind.error, scope: UNBIND_SCOPE }}
    >
      <p style={{ margin: 0 }}>
        Unbind the verifier from &ldquo;{topic}&rdquo;? Its webhook ingress becomes OPEN —
        unauthenticated requests are accepted until a verifier is bound again.
      </p>
    </ConfirmDialog>
  );
}

export function TopicVerifiers({
  verifiers,
  lineEnds,
}: {
  readonly verifiers: Record<string, TopicVerifier>;
  /** The page's line of a refusal that lands once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const dialogs = useOpenDialog<{ readonly topic: string }>();
  const { dialog } = dialogs;

  const canUnbind = useCanWrite(apiRoutes.delete_api_hooks_topics_topic_verifier.path, 'DELETE');
  const entries = Object.entries(verifiers);
  if (entries.length === 0) return null;
  return (
    <div
      data-testid="topic-verifiers"
      style={{
        marginTop: 'var(--tai-space-4)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--tai-space-2)',
      }}
    >
      <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>Topic verifiers</h3>
      {entries.map(([topic, binding]) => {
        const configKeys = Object.keys(binding.config);
        return (
          <div
            key={topic}
            data-testid={`topic-verifier-${topic}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--tai-space-2)',
              flexWrap: 'wrap',
            }}
          >
            <Badge variant="neutral">{topic}</Badge>
            <span style={{ color: 'var(--tai-color-text-muted)' }}>verified by</span>
            <Badge variant="primary">{binding.verifier}</Badge>
            {configKeys.length > 0 ? (
              <span
                style={{ color: 'var(--tai-color-text-muted)', fontSize: 'var(--tai-text-sm)' }}
              >
                config: {configKeys.join(', ')}
              </span>
            ) : null}
            {canUnbind ? (
              <Button
                variant="ghost"
                aria-label={`Unbind verifier from ${topic}`}
                onClick={() => {
                  lineEnds.opened();
                  dialogs.open({ topic });
                }}
              >
                Unbind
              </Button>
            ) : null}
          </div>
        );
      })}
      {dialog !== null ? (
        <UnbindVerifierDialog
          key={dialogs.key}
          topic={dialog.topic}
          onFailed={dialogs.failureOfDialogAct(dialog, lineEnds.failed)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </div>
  );
}
