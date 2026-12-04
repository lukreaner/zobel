import type { LoginState } from '#lib/zobel/bots/replies.js';

/** How a bot's login shows: its label and the badge's colour. */
export function loginBadge(state: LoginState): {
  label: string;
  variant: 'success' | 'warning' | 'neutral' | 'critical';
} {
  switch (state) {
    case 'in':
      return { label: 'zobel.bots.loggedIn', variant: 'success' };
    case 'out':
      return { label: 'zobel.bots.loggedOut', variant: 'neutral' };
    case 'broken':
      return { label: 'zobel.bots.broken', variant: 'critical' };
    case 'unknown':
      return { label: 'zobel.bots.unknown', variant: 'warning' };
  }
}
