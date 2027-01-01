/** The fixed signed-in identity a frame draws in place of the capture key's own. */
/** @import { Page } from '@playwright/test' */
import { answerGet, liveData } from './route-stubs.mjs';

/** The fixed identity the session frames name in place of the minted key's own `user_id`. */
export const FRAMED_SESSION_USER = 'studio-docs-admin';

/** The fixed owner the session frames lay over the minted key's own: the principal the
 * framed session acts as, so a stub record it owns names this owner. */
export const FRAMED_SESSION_OWNER = 'docs-owner';

export const FRAMED_SESSION_FIELDS = {
  user_id: FRAMED_SESSION_USER,
  owner_user_id: FRAMED_SESSION_OWNER,
  principal: { user_id: FRAMED_SESSION_OWNER, display_name: FRAMED_SESSION_OWNER, kind: 'human' },
};

/**
 * Serve `GET /api/auth/me` as the live projection with `fields` laid over it, so a frame
 * draws a fixed session identity whatever the capture key resolves to. A live answer that
 * is not a projection fails the capture loudly.
 *
 * @param {Page} page
 * @param {object} fields
 */
export async function stubSessionFields(page, fields) {
  await answerGet(page, '/api/auth/me', async (route) => {
    const projection = await liveData(route, '/api/auth/me');
    if (typeof projection?.user_id !== 'string') {
      throw new Error(`GET /api/auth/me carried no projection: ${JSON.stringify(projection)}`);
    }
    return { ...projection, ...fields };
  });
}
