import type { Preferences } from '#lib/settings/definitions.js';

/**
 * Where Zobel starts out other than Sable: in the messenger look, with its list menu floating at
 * the bottom, and with what that look turns on in Sable's own settings (messages in bubbles, the
 * last message under each chat). They are the defaults of the deployment, under whatever a
 * deployment's `config.json` sets in `settingsDefaults`, so anything a person chose stays as it
 * is, and picking Sable's look still sets Sable's values (`chooseChatLook`).
 */
export const ZOBEL_DEFAULTS = {
  chatLook: 'messenger',
  chatLookMenu: 'bottom',
  layout: 'bubble',
  messagePreviews: 'all',
  replyPreviewStyle: 'expanded',
} as const satisfies Partial<Preferences>;

/** The deployment's defaults with Zobel's under them. */
export function withZobelDefaults(
  configured: Record<string, unknown> | undefined
): Record<string, unknown> {
  return { ...ZOBEL_DEFAULTS, ...configured };
}
