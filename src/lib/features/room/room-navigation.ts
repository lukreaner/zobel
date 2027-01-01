import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
import { afterOverlayPops, overlayBackDepth } from '#lib/platform/overlay-back.svelte.js';
import { supportsKeyboardShortcuts } from '#lib/platform/os.js';
import { resolve } from '$app/paths';
import { page } from '$app/state';
import { tick } from 'svelte';

import type { RoomListItemView } from '#src/generated/protocol';

import {
  findRoomByPathId,
  roomPathParam,
  roomPathParamFromId,
} from '#lib/rooms/room-list.svelte.js';
import { isEditableTarget } from '#lib/ui/shortcuts/binding.js';
import { matchesAppLayout } from '#lib/ui/app-layout.svelte.js';
import { focusRegion } from '#lib/ui/shortcuts/focus-regions.js';
import { personOf } from '#lib/zobel/people/people.svelte.js';
import { chatDrawn } from '#lib/zobel/chat-drawn.js';
import { focusComposerOnOpen } from '#lib/zobel/composer-focus.js';
import { leaveChatSliding } from '#lib/zobel/drawer-motion.js';
import { hasListBehind, MOBILE_TAB_PATHS } from '#lib/zobel/mobile-navigation.js';

export { MOBILE_TAB_PATHS };

let enteredFrom: string | null = null;

export function trackRoomEntry(): void {
  afterNavigate((navigation) => {
    const wentBack = navigation.type === 'popstate' && navigation.delta < 0;
    enteredFrom = wentBack ? null : (navigation.from?.url.pathname ?? null);
  });
}

function roomListPath(): string {
  if (page.url.pathname.startsWith('/home/')) return resolve('/(app)/home');
  if (page.url.pathname.startsWith('/direct/')) return resolve('direct');
  if (page.url.pathname.startsWith('/space/') && page.params.spaceId) {
    const spaceId = roomPathParamFromId(page.params.spaceId);
    return matchesAppLayout()
      ? resolve('/(app)/space/[spaceId]/lobby', { spaceId })
      : resolve('/(app)/space/[spaceId]', { spaceId });
  }
  return resolve('/(app)/rooms');
}

export async function leaveRoomView(): Promise<void> {
  await afterOverlayPops();
  const target = roomListPath();
  if (enteredFrom === target) {
    enteredFrom = null;
    history.back();
    return;
  }
  // eslint-disable-next-line svelte/no-navigation-without-resolve -- roomListPath() resolves the route itself
  await goto(target);
}

export function backToRoomList(): void {
  if (page.state.roomBack) {
    history.back();
    return;
  }
  if (matchesAppLayout()) {
    void leaveRoomView();
    return;
  }
  // Zobel: the list slides in first, then the app goes back (drawer-motion.ts).
  const href = page.url.href;
  if (
    leaveChatSliding(() => {
      if (href === page.url.href) setMobileDrawerOpen(true);
    })
  )
    return;
  setMobileDrawerOpen(true);
}

export function revealRoomListOnBack(): boolean {
  const revealable =
    !matchesAppLayout() &&
    ROOM_PATH.test(page.url.pathname) &&
    overlayBackDepth(page.state) === 0 &&
    !page.state.settings &&
    page.state.mobileDrawer !== 'open';
  if (revealable) setMobileDrawerOpen(true);
  return revealable;
}

export function setMobileDrawerOpen(open: boolean): void {
  if (open && hasListBehind(page.state)) {
    history.back();
    return;
  }
  // eslint-disable-next-line svelte/no-navigation-without-resolve -- shallow state on the current URL
  void goto('', {
    shallow: true,
    replace: open,
    state: { ...page.state, mobileDrawer: open ? 'open' : 'closed', mobileDrawerBack: !open },
    persistState: true,
  });
}

const TREE_REGIONS = '[data-focus-region="rooms"], [data-focus-region="spaces"]';

const ROOM_PATH =
  /^\/(?:(?:home|rooms|direct)\/[^/]+|space\/[^/]+\/(?!lobby$|create-room$|create-space$|rules$)[^/]+)$/;

const LIST_PATH = /^\/(?:home|rooms|direct|space\/[^/]+)$/;

const COMPOSER_REGION = '[data-focus-region="composer"]';
const ROOM_HEADING = '[data-room-heading]';
const HEADING_ATTEMPTS = 10;

export function trackRouteFocus(): (href: string) => Promise<void> {
  let origin: Element | null = null;
  let composerObserver: MutationObserver | undefined;
  let composerNavigation: { href: string } | undefined;
  beforeNavigate(() => {
    composerObserver?.disconnect();
    origin = document.activeElement;
  });
  afterNavigate((navigation) => {
    const from = origin;
    origin = null;
    const fromTree = from?.isConnected && from.closest(TREE_REGIONS);
    const to = navigation.to?.url;
    let attempts = HEADING_ATTEMPTS;
    const focusHeading = () => {
      if (document.activeElement !== document.body) return;
      const heading = document.querySelector<HTMLElement>(ROOM_HEADING);
      if (heading) heading.focus({ preventScroll: true });
      else if (--attempts > 0) requestAnimationFrame(focusHeading);
    };
    const shortcut = navigation.type === 'goto' && to?.href === composerNavigation?.href;
    if (
      to &&
      ROOM_PATH.test(to.pathname) &&
      ((shortcut && supportsKeyboardShortcuts()) || (fromTree && focusComposerOnOpen())) &&
      matchesAppLayout()
    ) {
      const focusComposer = () => {
        const active = document.activeElement;
        const movedOn =
          active !== document.body && active !== from && !active?.matches(ROOM_HEADING);
        if (movedOn || focusRegion('composer')) {
          composerObserver?.disconnect();
          return true;
        }
        return false;
      };
      if (!focusComposer()) {
        composerObserver = new MutationObserver(focusComposer);
        composerObserver.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['contenteditable'],
        });
        // Read-only and upgraded rooms never get a composer.
        focusHeading();
      }
      return;
    }
    if (fromTree) {
      if (document.activeElement === document.body && from instanceof HTMLElement) from.focus();
      return;
    }
    if (
      from instanceof HTMLElement &&
      !from.closest('[role="dialog"]') &&
      (isEditableTarget(from) || from.closest(COMPOSER_REGION))
    ) {
      return;
    }
    if (!to || !ROOM_PATH.test(to.pathname)) return;
    focusHeading();
  });

  return async (href) => {
    const request = { href: new URL(href, page.url.href).href };
    composerNavigation = request;
    try {
      // eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass a resolved href
      await goto(href);
    } finally {
      if (composerNavigation === request) composerNavigation = undefined;
    }
  };
}

export function isRoomSwitch(href: string): boolean {
  const target = new URL(href, page.url.href).pathname;
  return (
    page.params.roomId !== undefined &&
    target !== page.url.pathname &&
    ROOM_PATH.test(target) &&
    !matchesAppLayout()
  );
}

export async function dropSearchParams(
  names: readonly string[],
  state: App.PageState = page.state
): Promise<void> {
  const url = new URL(page.url.href);
  for (const name of names) url.searchParams.delete(name);
  // eslint-disable-next-line svelte/no-navigation-without-resolve -- rewrites the query of the current, already resolved URL
  await goto(url, {
    replace: true,
    reset: false,
    state,
    persistState: page.state.mobileDrawer !== undefined,
  });
}

function withoutThread(url: URL): string {
  const clean = new URL(url.href);
  clean.searchParams.delete('thread');
  return `${clean.pathname}${clean.search}${clean.hash}`;
}

function revealMobileRoom(href: string, hasThread: boolean): void {
  if (!hasThread) {
    setMobileDrawerOpen(false);
    return;
  }
  // eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass a resolved href
  void goto(href, {
    replace: false,
    reset: false,
    state: {
      ...page.state,
      mobileDrawer: 'closed',
      mobileDrawerBack: true,
      // Zobel: tapped in the list, the thread goes back to it (thread-over-list.ts).
      zobelThreadOverList: page.state.mobileDrawer === 'open',
    },
    persistState: true,
  });
}

// A slow room can finish drawing after a newer tap, even on the same URL.
let pendingReveal = 0;

export function goToPage(href: string): void {
  const request = ++pendingReveal;
  const url = new URL(href, page.url.href);
  const target = url.pathname;
  const mobile = !matchesAppLayout();
  const hasThread = url.searchParams.has('thread');
  // A second tap on the current tab must not push a closed chat drawer onto history.
  if (mobile && (MOBILE_TAB_PATHS.has(target) || LIST_PATH.test(target))) {
    if (url.href === page.url.href) return;
  } else if (target === page.url.pathname && mobile) {
    if (page.url.searchParams.has('thread')) {
      // eslint-disable-next-line svelte/no-navigation-without-resolve -- withoutThread() preserves the resolved route
      void goto(withoutThread(url), {
        replace: true,
        state: { ...page.state },
        persistState: true,
      }).then(() => {
        if (request === pendingReveal && page.url.pathname === target)
          revealMobileRoom(href, hasThread);
      });
    } else {
      revealMobileRoom(href, hasThread);
    }
    return;
  }
  if (mobile) {
    const onTab = MOBILE_TAB_PATHS.has(page.url.pathname);
    if (MOBILE_TAB_PATHS.has(target)) {
      // eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass a resolved href
      void goto(href, {
        replace: onTab,
        state: { tabBack: onTab ? page.state.tabBack : true },
        persistState: true,
      });
      return;
    }
    if (LIST_PATH.test(target) && (onTab || LIST_PATH.test(page.url.pathname))) {
      if (onTab && page.state.tabBack) history.back();
      // eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass a resolved href
      else void goto(href, { replace: true, state: {}, persistState: true });
      return;
    }
  }
  const roomSwitch = isRoomSwitch(href);
  const fromList = page.state.mobileDrawer === 'open' || LIST_PATH.test(page.url.pathname);
  if (roomSwitch || (mobile && ROOM_PATH.test(target) && fromList)) {
    // The list entry must hold the open room, or Back reloads the previous one under the drawer.
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass a resolved href
    void goto(hasThread ? withoutThread(url) : href, {
      replace: roomSwitch,
      state: { mobileDrawer: 'open' },
      persistState: true,
    }).then(async () => {
      await chatDrawn();
      if (request === pendingReveal && page.url.pathname === target)
        revealMobileRoom(href, hasThread);
    });
    return;
  }
  // eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass a resolved href
  void goto(href, { replace: false, state: {}, persistState: true });
}

/** How long a back step may take before the chat from a notification opens anyway. */
const WENT_BACK_MS = 1000;

function wentBack(): Promise<void> {
  return new Promise((done) => {
    const finish = (): void => {
      clearTimeout(timer);
      window.removeEventListener('popstate', finish);
      void tick().then(done);
    };
    const timer = setTimeout(finish, WENT_BACK_MS);
    window.addEventListener('popstate', finish, { once: true });
    history.back();
  });
}

/**
 * Zobel: opens the chat of a tapped notification. On a phone it opens over the list, as a chat
 * tapped in the list does, so that back goes to the list. Laid on top of whatever was open, as
 * before, back led to that instead: to the chat that was open before, or to this chat again.
 */
export async function openNotifiedRoom(href: string, notified: string | null): Promise<void> {
  const notice = notified === null ? {} : { notified };
  if (matchesAppLayout()) {
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass a resolved href
    await goto(href, { state: notice });
    return;
  }
  // A chat over the list makes way first, so that the new one takes its place over the list.
  const request = ++pendingReveal;
  if (hasListBehind(page.state)) await wentBack();
  if (request !== pendingReveal) return;
  const target = new URL(href, page.url.href).pathname;
  if (page.url.pathname !== target || page.state.mobileDrawer !== 'open') {
    // The list entry holds the chat, as in goToPage; one in place of the chat it held before.
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass a resolved href
    await goto(href, {
      replace: ROOM_PATH.test(page.url.pathname),
      state: { mobileDrawer: 'open' },
      persistState: true,
    });
    if (request !== pendingReveal || page.url.pathname !== target) return;
    await chatDrawn();
    if (request !== pendingReveal || page.url.pathname !== target) return;
  }
  // eslint-disable-next-line svelte/no-navigation-without-resolve -- shallow state on the current URL
  await goto('', {
    shallow: true,
    state: { ...page.state, mobileDrawer: 'closed', mobileDrawerBack: true, ...notice },
    persistState: true,
  });
}

export function scopedSearchQuery(
  operator: 'in' | 'space',
  room: RoomListItemView | undefined,
  roomId: string
): string {
  // Repeated "in:" tokens form a union. IDs avoid ambiguities when the
  // same person has an identical display name on several bridges.
  const person = operator === 'in' ? personOf(roomId) : undefined;
  if (person) return person.rooms.map((id) => `in:${id} `).join('');
  const label = room?.canonical_alias ?? room?.name ?? roomId;
  const scope = label.includes(' ') ? `"${label}"` : label;
  return `${operator}:${scope} `;
}

export function scopedSearchPath(
  operator: 'in' | 'space',
  room: RoomListItemView | undefined,
  roomId: string
): string {
  return `${resolve('/(app)/search')}?q=${encodeURIComponent(scopedSearchQuery(operator, room, roomId))}`;
}

export function contextSearchPath(
  rooms: readonly RoomListItemView[],
  roomPathId: string | undefined,
  spacePathId: string | undefined
): string {
  const room = findRoomByPathId(rooms, roomPathId);
  if (room) return scopedSearchPath('in', room, room.room_id);
  const space = findRoomByPathId(rooms, spacePathId);
  if (space) return scopedSearchPath('space', space, space.room_id);
  return resolve('/(app)/search');
}

export function searchInRoom(room: RoomListItemView | undefined, roomId: string): void {
  const target = scopedSearchPath('in', room, roomId);

  // eslint-disable-next-line svelte/no-navigation-without-resolve -- scopedSearchPath() resolves the route itself
  goto(target, { state: { roomBack: true } }).catch((error: unknown) => {
    console.debug('[sable room] search navigation failed', error);
  });
}

export function createRoomPath(
  rooms: readonly RoomListItemView[],
  space: RoomListItemView | null,
  canAddChildren: boolean
): string {
  return space === null || !canAddChildren
    ? resolve('create-room')
    : resolve('/(app)/space/[spaceId]/create-room', { spaceId: roomPathParam(space, rooms) });
}
