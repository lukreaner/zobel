import { invoke } from '@tauri-apps/api/core';

import { compactRule, type Override, type Rule } from '#lib/notifications/quiet.js';
import { isAndroid } from '#lib/platform/os.js';
import type { Quiet } from './books.svelte.js';

type ExpandedRule = Omit<Rule, 'targeted' | 'profile'> & { profile: Quiet };

let writing = Promise.resolve();

// The push receiver has no WebView when Android restarts it. Copy only what it
// needs to decide at delivery time, without profile names or network labels.
export function publishAndroidQuiet(
  owner: string | null,
  input: readonly (Rule | ExpandedRule)[],
  override: Override
): Promise<void> {
  if (!owner || !isAndroid()) return Promise.resolve();
  const rules = input.map((rule) =>
    compactRule({
      ...rule,
      targeted:
        'targeted' in rule
          ? rule.targeted
          : Boolean(
              rule.blocked.length || rule.profile.muted.length || rule.profile.networks.length
            ),
    })
  );
  const payload = JSON.stringify({ rules, override });
  writing = writing
    .then(async () => {
      await invoke('set_android_quiet', { owner, rules: payload });
    })
    .catch(() => {
      // Older shells have no background policy bridge.
    });
  return writing;
}
