import { page } from '$app/state';

import { findRoomByPathId, useRoomList } from '#lib/rooms/room-list.svelte.js';
import { preferences, setPreference, syncsPreference } from '#lib/settings/preferences.svelte.js';
import type { Preferences } from '#lib/settings/definitions.js';

import './messenger-look.css';
import './glass-look.css';
import './liquid-glass.css';
import './sable-fixes.css';
import { trackBridgeBots } from './bridge-bots.svelte.js';
import { trackLastList } from './last-list.svelte.js';
import { watchMessageMenus } from './reactions-near.js';
import { trackMotion } from './motion.svelte.js';
import { provideRoomSpaces } from './space-choices.svelte.js';
import { forgetKeptMessages } from './kept-messages.svelte.js';

export type ChatLook = 'sable' | 'messenger';

/** Whether the app looks like a messenger such as Signal or Beeper rather than like Sable. */
export function messengerLook(): boolean {
  return preferences.chatLook === 'messenger';
}

/** Whether the messenger look's list menu floats at the bottom, within reach of a thumb. */
export function listMenuAtBottom(): boolean {
  return messengerLook() && preferences.chatLookMenu === 'bottom';
}

/** Whether the messenger look's list menu sits above the list of chats, as its title. */
export function listMenuAtTop(): boolean {
  return messengerLook() && preferences.chatLookMenu === 'top';
}

/**
 * Whether Sable's bar of spaces runs down the left edge: always in Sable's look, and in the
 * messenger look when it is chosen in place of the list menu ("At the left edge"), as in Sable
 * or Discord, with the list of chats still drawn as a messenger's.
 */
export function spaceBarShown(): boolean {
  return !messengerLook() || preferences.chatLookMenu === 'rail';
}

/** Where the messenger look's list menu is, for `messenger-look.css`. */
function listMenuPlace(): 'top' | 'bottom' | 'rail' {
  if (listMenuAtBottom()) return 'bottom';
  return messengerLook() && preferences.chatLookMenu === 'rail' ? 'rail' : 'top';
}

type PresetKey = 'layout' | 'alignOwnMessages' | 'messagePreviews' | 'replyPreviewStyle';

/**
 * Sable's own settings the messenger look turns on with it: messages in bubbles with your own on
 * the right, and the last message under every chat. Each stays a setting of its own, so it can be
 * changed again afterwards.
 */
const MESSENGER: { [K in PresetKey]: Preferences[K] } = {
  layout: 'bubble',
  alignOwnMessages: true,
  messagePreviews: 'all',
  replyPreviewStyle: 'expanded',
};

const SABLE: { [K in PresetKey]: Preferences[K] } = {
  layout: 'modern',
  alignOwnMessages: true,
  messagePreviews: 'off',
  replyPreviewStyle: 'connected',
};

function apply(values: { [K in PresetKey]: Preferences[K] }, from?: typeof values): void {
  for (const key of Object.keys(values) as PresetKey[]) {
    // A device-only look must not change the other devices' shared preview settings.
    if (preferences.settingsSync && !syncsPreference('chatLook') && syncsPreference(key)) continue;
    // Going back to Sable's look only undoes what the messenger look set and nobody changed since.
    if (from && preferences[key] !== from[key]) continue;
    setPreference(key, values[key] as never);
  }
}

/** Called when someone picks a look in the settings. */
export function chooseChatLook(look: string): void {
  if (look === 'messenger') apply(MESSENGER);
  else apply(SABLE, MESSENGER);
}

/**
 * Marks the page with the current look, which `messenger-look.css` styles, and whether the open
 * chat is one with a single other person, where messengers leave out names and pictures.
 * Call it while a component inside the signed-in app starts.
 */
export function trackChatLook(): void {
  const roomList = useRoomList();
  provideRoomSpaces(roomList.roomSpaces);
  trackMotion();
  trackBridgeBots();
  trackLastList();
  $effect(() => watchMessageMenus());
  $effect(() => {
    document.documentElement.dataset.zobelLook = preferences.chatLook;
    document.documentElement.dataset.zobelListMenu = listMenuPlace();
    // Liquid glass (Appearance → Liquid glass), for `glass-look.css` and `liquid-glass.css`.
    document.documentElement.dataset.zobelGlass = preferences.glassLook;
    // Speech bubbles with a tail, and voice messages in a bubble (messenger-look.css).
    document.documentElement.dataset.zobelTails = preferences.bubbleTails;
    document.documentElement.dataset.zobelVoiceBubble = preferences.voiceBubble ? 'on' : 'off';
    // Bubbles behind emoji alone, around files and around their text (messenger-look.css).
    document.documentElement.dataset.zobelEmojiBubble = preferences.emojiBubble ? 'on' : 'off';
    document.documentElement.dataset.zobelFileBubble = preferences.fileBubble ? 'on' : 'off';
    document.documentElement.dataset.zobelFileCaptionBubble = preferences.fileCaptionBubble
      ? 'on'
      : 'off';
  });
  $effect(() => {
    // Switched off: the copies of deleted messages go with it (kept-messages.svelte.ts).
    if (!preferences.keepDeletedMessages) void forgetKeptMessages();
  });
  $effect(() => {
    // How large the badge of a bridged network is next to a chat, for `sable-fixes.css`.
    document.documentElement.style.setProperty(
      '--zobel-bridge-badge-scale',
      String(preferences.bridgeBadgeSize)
    );
  });
  $effect(() => {
    const room = findRoomByPathId(roomList.rooms, page.params.roomId);
    const oneToOne =
      room !== undefined &&
      room.is_direct &&
      room.direct_targets.length <= 1 &&
      room.group_members.length === 0;
    document.documentElement.dataset.zobelChat = oneToOne ? 'one-to-one' : 'group';
  });
}
