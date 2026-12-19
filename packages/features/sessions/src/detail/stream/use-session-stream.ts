/** A session's timeline and how its stream stands, for as long as the caller is mounted. */
import { readAgain, useApi, useOnUnauthorized } from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { OPENING_STREAM, type SessionStream, startSessionStream } from './session-stream';

/** `recordKey` is the query key of the session's record, which the stream has read again. */
export function useSessionStream(sessionId: string, recordKey: readonly unknown[]): SessionStream {
  const api = useApi();
  const queryClient = useQueryClient();
  const onUnauthorized = useOnUnauthorized();
  const [stream, setStream] = useState(OPENING_STREAM);
  // Read through a ref: a key made anew by a render does not reopen the stream.
  const recordKeyRef = useRef(recordKey);
  recordKeyRef.current = recordKey;

  useEffect(() => {
    const stop = startSessionStream({
      open: (signal, lastEventId) => api.streamSessionEvents(sessionId, signal, lastEventId),
      readRecord: () => readAgain(queryClient, recordKeyRef.current),
      onUnauthorized,
      publish: setStream,
    });
    return () => {
      stop();
      setStream(OPENING_STREAM);
    };
  }, [api, onUnauthorized, queryClient, sessionId]);

  return stream;
}
