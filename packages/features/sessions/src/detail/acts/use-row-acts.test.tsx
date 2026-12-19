/** The acts asked at the timeline's rows: the forced close, and one object until an offer changes. */
import { ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { settleReads } from '@tai42/test-support';
import { act, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { sessionFrame } from '../fold/test-utils';
import { type ActsApi, actsApi, renderActs } from './test-utils';

let api: ActsApi;
beforeEach(() => {
  api = actsApi();
});

const row = () => screen.getByTestId('row');
const force = () => screen.findByRole('button', { name: 'Force at the row' });

describe('the forced close at a row', () => {
  it('writes the close by force, in flight at its row and then pending', async () => {
    const answer = deferred<unknown>();
    api.closeSession.mockReturnValue(answer.promise);
    const view = renderActs({ api });
    await view.user.click(await force());
    expect(api.closeSession.mock.calls).toEqual([['ses-1', { force: true }]]);
    expect(row()).toHaveTextContent('pending');
    expect(screen.getByRole('button', { name: 'Close…' })).toBeDisabled();
    await act(async () => {
      answer.resolve({});
      await answer.promise;
    });
    expect(row()).toBeEmptyDOMElement();
    expect(await force()).toBeDisabled();
    view.receive(sessionFrame('session.failed', { code: 'close_failed', message: 'it stopped' }));
    expect(await force()).toBeEnabled();
  });

  it('shows its refusal at its row until the next act', async () => {
    api.closeSession.mockRejectedValueOnce(new ApiError('the session is held', 503));
    const view = renderActs({ api, session: { state: 'running' } });
    await view.user.click(await force());
    expect(row()).toHaveTextContent('the session is held');
    expect(screen.getByTestId('lines')).toBeEmptyDOMElement();
    expect(await force()).toBeEnabled();
    await view.user.click(screen.getByRole('button', { name: 'Stop' }));
    expect(row()).toBeEmptyDOMElement();
  });
});

describe('a history read again from its start', () => {
  it("takes a row's refusal with the rows", async () => {
    api.closeSession.mockRejectedValueOnce(new ApiError('the session is held', 503));
    const view = renderActs({ api });
    await view.user.click(await force());
    expect(row()).toHaveTextContent('the session is held');
    view.replay();
    expect(row()).toBeEmptyDOMElement();
    expect(screen.getByTestId('lines')).toBeEmptyDOMElement();
  });

  it('leaves the refusal of an act asked before it to the header, whatever row stands there', async () => {
    const answer = deferred<unknown>();
    api.closeSession.mockReturnValueOnce(answer.promise);
    const view = renderActs({ api });
    await view.user.click(await force());
    view.replay();
    expect(row()).toBeEmptyDOMElement();
    await act(async () => {
      answer.reject(new ApiError('the session is held', 503));
      await answer.promise.catch(() => undefined);
    });
    expect(row()).toBeEmptyDOMElement();
    expect(screen.getByTestId('lines')).toHaveTextContent('the session is held');
  });
});

describe("the rows' controls", () => {
  it('stay one object through the events of the timeline, a new one where an offer changes', async () => {
    const view = renderActs({ api });
    await settleReads();
    const before = view.rows.at(-1)?.rowControls;
    view.receive(sessionFrame('message.delta', { text: 'a' }, { turn: 1 }));
    view.receive(sessionFrame('session.asleep', {}));
    expect(view.rows.at(-1)?.rowControls).toBe(before);
    view.become({ state: 'expired' });
    expect(view.rows.at(-1)?.rowControls).not.toBe(before);
    expect(view.rows.at(-1)?.rowControls.rewindTo).toBeUndefined();
  });

  it('say how the acts stand in one object through the events of the timeline', async () => {
    api.closeSession.mockRejectedValueOnce(new ApiError('the session is held', 503));
    const view = renderActs({ api });
    await view.user.click(await force());
    expect(row()).toHaveTextContent('the session is held');
    const before = view.rows.at(-1)?.rowActs;
    view.receive(sessionFrame('message.delta', { text: 'a' }, { turn: 1 }));
    expect(view.rows.at(-1)?.rowActs).toBe(before);
  });
});
