import type { TimelineItemView } from '#src/generated/protocol';
import type { KnownLogin } from '../bots/bots.svelte.js';

const RECENT = 12 * 60 * 60 * 1000;
const FAILURE =
  /(?:not (?:logged in|connected)|(?:failed|unable) to (?:bridge|send|deliver)|could not (?:bridge|send|deliver)|disconnected|bad.credentials|logged out|nicht (?:angemeldet|verbunden|zugestellt)|verbindung getrennt)/i;
const RECOVERED = /(?:reconnected|successfully (?:connected|logged in)|wieder verbunden)/i;

/** No ping is sent. Only recent reports from a room's actual bridge bot count. */
export function bridgeWarning(
  items: readonly TimelineItemView[],
  bots: readonly string[],
  login: (bot: string) => KnownLogin | undefined,
  now = Date.now()
): boolean {
  if (!bots.length) return false;
  return bots.some((bot) => {
    const checked = login(bot);
    const since = Math.max(now - RECENT, checked?.checkedAt ?? 0);
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      if (item.timestamp < since || item.sender !== bot || item.content.kind !== 'message')
        continue;
      if (FAILURE.test(item.content.body)) return true;
      if (RECOVERED.test(item.content.body)) return false;
    }
    return Boolean(
      checked &&
      (checked.checkedAt ?? 0) >= now - RECENT &&
      (checked.state === 'broken' || checked.state === 'out')
    );
  });
}
