import { page } from '$app/state';

import { useCoreClient } from '#lib/core/context.js';

import { listOfRoute, rememberList } from './start-page.js';

/**
 * Remembers which list of chats was open last, so the app can start there again (setting
 * "Reopen the last list", read in `start-page.ts`). Pages outside the lists, such as the
 * settings or search, leave the remembered list as it is. Call it while the signed-in app starts.
 */
export function trackLastList(): void {
  const core = useCoreClient();
  $effect(() => {
    const accountId = core.session?.account_id;
    const list = listOfRoute(page.route.id, page.params.spaceId);
    if (accountId && list) rememberList(accountId, list);
  });
}
