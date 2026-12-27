/** The query-key factory pins the tuples the hooks surface shares with settings. */
import { describe, expect, it } from 'vitest';

import { conversationTargetsKey, hooksListKey, tokensPayloadKey } from './keys';

describe('hooks query keys', () => {
  // Settings' key-mint invalidates this exact tuple.
  it('re-exports the shared api-key tuple', () => {
    expect(tokensPayloadKey).toEqual(['auth-tokens-payload']);
  });

  it('no topic name meets the conversation targets', () => {
    expect(hooksListKey('conversation-targets')).not.toEqual(conversationTargetsKey);
    expect(conversationTargetsKey[0]).not.toBe(hooksListKey('')[0]);
  });
});
