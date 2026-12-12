/** A tab has one history entry, regardless of how many other tabs were visited before it. */
const TAB_ROOTS = ['/navigate', '/inbox', '/profile', '/alerts', '/bookmarks', '/bots'];
export const MOBILE_TAB_PATHS: ReadonlySet<string> = new Set(TAB_ROOTS);
const CHAT_ROOTS = ['/rooms', '/direct', '/space', '/home'];

function under(pathname: string, root: string): boolean {
  return pathname === root || pathname.startsWith(root + '/');
}

/** Stable identities for transitions, independent of the order chosen in Settings. */
export function tabOf(pathname: string): number {
  if (CHAT_ROOTS.some((root) => under(pathname, root))) return 0;
  const index = TAB_ROOTS.findIndex((root) => under(pathname, root));
  return index < 0 ? -1 : index + 1;
}

/** The history entry underneath this room belongs to the list. */
export function hasListBehind(state: App.PageState): boolean {
  return state.mobileDrawerBack === true && state.mobileDrawer !== 'open';
}
