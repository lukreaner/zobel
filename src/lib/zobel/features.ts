/**
 * What Zobel adds to Sable that people notice, for Settings → "New in Zobel" (`ZobelFeatures.svelte`)
 * and the welcome after the first start (`welcome/ZobelWelcome.svelte`). Fixes and technical
 * differences (name, links, workflows) are left out; the README's list "How Zobel differs from
 * Sable" has all of them.
 *
 * A feature links to the settings that change it, by the key the settings registry knows it by,
 * so a link follows a setting that Sable moves to another page. `features.test.ts` checks that
 * every key still exists.
 */
import type { Component } from 'svelte';
import AppWindowIcon from 'phosphor-svelte/lib/AppWindowIcon';
import ArchiveIcon from 'phosphor-svelte/lib/ArchiveIcon';
import ArrowsOutLineVerticalIcon from 'phosphor-svelte/lib/ArrowsOutLineVerticalIcon';
import DiscordLogoIcon from 'phosphor-svelte/lib/DiscordLogoIcon';
import BellIcon from 'phosphor-svelte/lib/BellIcon';
import BellRingingIcon from 'phosphor-svelte/lib/BellRingingIcon';
import CalendarPlusIcon from 'phosphor-svelte/lib/CalendarPlusIcon';
import ChatCircleIcon from 'phosphor-svelte/lib/ChatCircleIcon';
import ChatsCircleIcon from 'phosphor-svelte/lib/ChatsCircleIcon';
import ChecksIcon from 'phosphor-svelte/lib/ChecksIcon';
import ClockCounterClockwiseIcon from 'phosphor-svelte/lib/ClockCounterClockwiseIcon';
import DeviceMobileIcon from 'phosphor-svelte/lib/DeviceMobileIcon';
import DropHalfIcon from 'phosphor-svelte/lib/DropHalfIcon';
import EyeIcon from 'phosphor-svelte/lib/EyeIcon';
import FolderSimpleIcon from 'phosphor-svelte/lib/FolderSimpleIcon';
import GiftIcon from 'phosphor-svelte/lib/GiftIcon';
import SidebarSimpleIcon from 'phosphor-svelte/lib/SidebarSimpleIcon';
import ImageSquareIcon from 'phosphor-svelte/lib/ImageSquareIcon';
import GifIcon from 'phosphor-svelte/lib/GifIcon';
import HandTapIcon from 'phosphor-svelte/lib/HandTapIcon';
import HouseIcon from 'phosphor-svelte/lib/HouseIcon';
import ImageIcon from 'phosphor-svelte/lib/ImageIcon';
import KeyboardIcon from 'phosphor-svelte/lib/KeyboardIcon';
import LinkIcon from 'phosphor-svelte/lib/LinkIcon';
import ListBulletsIcon from 'phosphor-svelte/lib/ListBulletsIcon';
import LockSimpleIcon from 'phosphor-svelte/lib/LockSimpleIcon';
import MagnifyingGlassIcon from 'phosphor-svelte/lib/MagnifyingGlassIcon';
import MicrophoneIcon from 'phosphor-svelte/lib/MicrophoneIcon';
import PaletteIcon from 'phosphor-svelte/lib/PaletteIcon';
import PlugsIcon from 'phosphor-svelte/lib/PlugsIcon';
import ScrollIcon from 'phosphor-svelte/lib/ScrollIcon';
import ShareFatIcon from 'phosphor-svelte/lib/ShareFatIcon';
import SmileyIcon from 'phosphor-svelte/lib/SmileyIcon';
import SquaresFourIcon from 'phosphor-svelte/lib/SquaresFourIcon';
import SquareSplitHorizontalIcon from 'phosphor-svelte/lib/SquareSplitHorizontalIcon';
import TranslateIcon from 'phosphor-svelte/lib/TranslateIcon';
import UsersThreeIcon from 'phosphor-svelte/lib/UsersThreeIcon';
import WaveSineIcon from 'phosphor-svelte/lib/WaveSineIcon';

import {
  settingFocusId,
  settingsCategories,
  settingsTargets,
  type SettingsContext,
} from '#lib/settings/registry.js';

/** A setting by its registry key, or a whole page of the settings. */
export type FeatureLink = { setting: string } | { page: string; name: string };

export type FeatureGroup = 'look' | 'motion' | 'chats' | 'ai' | 'phone' | 'more';

export interface ZobelFeature {
  /** Text under `zobel.features.<id>` and `zobel.features.<id>Hint`. */
  id: string;
  group: FeatureGroup;
  /** The release of Zobel it came with. Those of the newest such release are marked as new. */
  since: string;
  icon: Component;
  /** Only on Android, which the page says next to its name. */
  android?: boolean;
  links: FeatureLink[];
}

export const FEATURE_GROUPS: readonly FeatureGroup[] = [
  'look',
  'motion',
  'chats',
  'ai',
  'phone',
  'more',
];

export const ZOBEL_FEATURES: readonly ZobelFeature[] = [
  { id: 'peopleTools', since: '0.43.0', group: 'chats', icon: UsersThreeIcon, links: [] },
  { id: 'chatRecap', since: '0.43.0', group: 'chats', icon: ClockCounterClockwiseIcon, links: [] },
  {
    id: 'searchTools',
    since: '0.43.0',
    group: 'ai',
    icon: MagnifyingGlassIcon,
    links: [{ page: 'ai', name: 'zobel.ai.title' }],
  },
  { id: 'actionInbox', since: '0.43.0', group: 'chats', icon: ChecksIcon, links: [] },
  {
    id: 'sendGuard',
    since: '0.43.0',
    group: 'chats',
    icon: LockSimpleIcon,
    links: [{ setting: 'zobel-guard' }],
  },
  {
    id: 'quietSchedules',
    since: '0.43.0',
    group: 'more',
    icon: BellIcon,
    links: [{ setting: 'zobel-quiet' }],
  },
  {
    id: 'audioTools',
    since: '0.43.0',
    group: 'chats',
    icon: MicrophoneIcon,
    links: [{ setting: 'voiceSkipSilence' }],
  },
  { id: 'privateCollections', since: '0.43.0', group: 'chats', icon: FolderSimpleIcon, links: [] },
  { id: 'dropForward', since: '0.43.0', group: 'chats', icon: ShareFatIcon, links: [] },
  { id: 'openChatTabs', since: '0.43.0', group: 'chats', icon: ChatsCircleIcon, links: [] },
  { id: 'floatingDesktop', since: '0.43.0', group: 'more', icon: AppWindowIcon, links: [] },
  { id: 'chatWrapped', since: '0.43.0', group: 'more', icon: GiftIcon, links: [] },
  { id: 'chatDesign', since: '0.43.0', group: 'look', icon: PaletteIcon, links: [] },
  { id: 'calendarSeries', since: '0.42.0', group: 'more', icon: CalendarPlusIcon, links: [] },
  {
    id: 'messengerLook',
    since: '0.2.0',
    group: 'look',
    icon: ChatsCircleIcon,
    links: [{ setting: 'chatLook' }, { setting: 'chatLookMenu' }],
  },
  {
    id: 'listFolders',
    // Since 0.18.0; the folders open and close since 0.21.0.
    since: '0.21.0',
    group: 'look',
    icon: FolderSimpleIcon,
    links: [{ setting: 'chatLookMenu' }],
  },
  {
    id: 'listMenuRail',
    since: '0.21.0',
    group: 'look',
    icon: SidebarSimpleIcon,
    links: [{ setting: 'chatLookMenu' }],
  },
  {
    id: 'customLogo',
    since: '0.21.0',
    group: 'look',
    icon: ImageSquareIcon,
    links: [{ setting: 'zobel-custom-logo' }],
  },
  {
    id: 'glassLook',
    since: '0.26.0',
    group: 'look',
    icon: DropHalfIcon,
    links: [{ setting: 'glassLook' }],
  },
  {
    id: 'designImport',
    since: '0.26.0',
    group: 'look',
    icon: PaletteIcon,
    links: [{ setting: 'zobel-design-editor' }],
  },
  {
    id: 'bubbleTails',
    since: '0.26.0',
    group: 'look',
    icon: ChatCircleIcon,
    links: [{ setting: 'bubbleTails' }],
  },
  {
    id: 'emojiFileBubbles',
    since: '0.27.0',
    group: 'look',
    icon: SmileyIcon,
    links: [
      { setting: 'emojiBubble' },
      { setting: 'fileBubble' },
      { setting: 'fileCaptionBubble' },
    ],
  },
  {
    id: 'voiceBubble',
    since: '0.26.0',
    group: 'look',
    icon: MicrophoneIcon,
    links: [{ setting: 'voiceBubble' }, { setting: 'zobel-design-editor' }],
  },
  {
    id: 'pictureBubbles',
    since: '0.18.0',
    group: 'look',
    icon: ImageIcon,
    links: [{ setting: 'chatLook' }],
  },
  {
    id: 'chatFaces',
    since: '0.8.0',
    group: 'look',
    icon: SmileyIcon,
    links: [{ setting: 'chatLook' }],
  },
  {
    id: 'appIcons',
    since: '0.4.0',
    group: 'look',
    icon: AppWindowIcon,
    links: [{ setting: 'app-icon' }],
  },
  {
    id: 'motion',
    since: '0.5.0',
    group: 'motion',
    icon: HandTapIcon,
    links: [{ setting: 'zobelMotion' }],
  },
  {
    id: 'bannerAway',
    since: '0.18.0',
    group: 'motion',
    icon: ScrollIcon,
    links: [{ setting: 'zobelMotion' }],
  },
  {
    id: 'keyboardMotion',
    since: '0.11.0',
    group: 'motion',
    icon: KeyboardIcon,
    android: true,
    links: [{ setting: 'keyboardMotion' }],
  },
  {
    id: 'liveChats',
    since: '0.40.0',
    group: 'motion',
    icon: WaveSineIcon,
    links: [{ setting: 'liveChatQuality' }, { setting: 'glassTilt' }],
  },
  {
    id: 'messagePhysics',
    since: '0.7.0',
    group: 'motion',
    icon: WaveSineIcon,
    links: [{ setting: 'messagePhysics' }],
  },
  {
    id: 'edgeStretch',
    since: '0.8.0',
    group: 'motion',
    icon: ArrowsOutLineVerticalIcon,
    links: [],
  },
  {
    id: 'manualReadReceipts',
    since: '0.1.0',
    group: 'chats',
    icon: EyeIcon,
    links: [{ setting: 'manualReadReceipts' }],
  },
  {
    id: 'hideBridgeMessages',
    since: '0.8.0',
    group: 'chats',
    icon: PlugsIcon,
    links: [{ setting: 'hideBridgeMessages' }],
  },
  {
    id: 'hideBridgeReceipts',
    since: '0.28.0',
    group: 'chats',
    icon: PlugsIcon,
    links: [{ setting: 'hideBridgeReceipts' }],
  },
  {
    id: 'bridgeBadgeSize',
    since: '0.23.0',
    group: 'chats',
    icon: PlugsIcon,
    links: [{ setting: 'bridgeBadgeSize' }],
  },
  {
    id: 'roomLinkPreviews',
    since: '0.24.0',
    group: 'chats',
    icon: LinkIcon,
    links: [],
  },
  { id: 'chatInbox', since: '0.26.0', group: 'chats', icon: ArchiveIcon, links: [] },
  {
    id: 'quietLowPriority',
    since: '0.28.0',
    group: 'chats',
    icon: ArchiveIcon,
    links: [{ setting: 'quietLowPriority' }, { setting: 'muteLowPriority' }],
  },
  { id: 'spaceChoices', since: '0.26.0', group: 'chats', icon: FolderSimpleIcon, links: [] },
  {
    id: 'voiceKeepsPlaying',
    since: '0.26.0',
    group: 'chats',
    icon: WaveSineIcon,
    links: [{ setting: 'voiceKeepsPlaying' }],
  },
  {
    id: 'sidebarThreadLimit',
    since: '0.38.0',
    group: 'chats',
    icon: ChatCircleIcon,
    links: [{ setting: 'sidebarThreadLimit' }],
  },
  {
    id: 'threadLinkPreviews',
    since: '0.26.0',
    group: 'chats',
    icon: LinkIcon,
    links: [],
  },
  {
    id: 'bridgedForwards',
    since: '0.26.0',
    group: 'chats',
    icon: ShareFatIcon,
    links: [{ setting: 'cleanBridgedForwards' }],
  },
  {
    id: 'directEncryption',
    since: '0.24.0',
    group: 'chats',
    icon: LockSimpleIcon,
    links: [],
  },
  {
    id: 'typingBelowSeen',
    since: '0.24.0',
    group: 'chats',
    icon: ChecksIcon,
    links: [{ setting: 'typingBelowSeen' }],
  },
  {
    id: 'people',
    since: '0.41.0',
    group: 'chats',
    icon: UsersThreeIcon,
    links: [],
  },
  {
    id: 'reminders',
    since: '0.41.0',
    group: 'chats',
    icon: BellRingingIcon,
    links: [],
  },
  {
    id: 'tapDates',
    since: '0.41.0',
    group: 'chats',
    icon: CalendarPlusIcon,
    links: [{ setting: 'tapDates' }],
  },
  {
    id: 'translate',
    since: '0.41.0',
    group: 'ai',
    icon: TranslateIcon,
    links: [{ page: 'ai', name: 'zobel.ai.title' }],
  },
  {
    id: 'transcriptSearch',
    since: '0.41.0',
    group: 'ai',
    icon: MagnifyingGlassIcon,
    links: [],
  },
  {
    id: 'keepDeletedMessages',
    since: '0.24.0',
    group: 'chats',
    icon: EyeIcon,
    links: [{ setting: 'keepDeletedMessages' }],
  },
  {
    id: 'designEditor',
    since: '0.25.0',
    group: 'look',
    icon: PaletteIcon,
    links: [{ setting: 'zobel-design-editor' }],
  },
  {
    id: 'chatListStatus',
    // Since 0.4.0 with clock and tick; the double tick for "read" came with 0.20.0.
    since: '0.20.0',
    group: 'chats',
    icon: ChecksIcon,
    links: [{ setting: 'chatListStatus' }],
  },
  { id: 'timeTravel', since: '0.40.0', group: 'chats', icon: ClockCounterClockwiseIcon, links: [] },
  { id: 'searchChats', since: '0.7.0', group: 'chats', icon: MagnifyingGlassIcon, links: [] },
  { id: 'updateNotes', since: '0.21.0', group: 'more', icon: GiftIcon, links: [] },
  {
    id: 'changelog',
    since: '0.8.0',
    group: 'more',
    icon: ClockCounterClockwiseIcon,
    links: [{ page: 'about', name: 'settings.about' }],
  },
  {
    id: 'voiceToText',
    since: '0.9.0',
    group: 'ai',
    icon: MicrophoneIcon,
    links: [{ page: 'ai', name: 'zobel.ai.title' }],
  },
  {
    id: 'dictation',
    since: '0.39.0',
    group: 'ai',
    icon: MicrophoneIcon,
    links: [{ page: 'ai', name: 'zobel.ai.title' }],
  },
  {
    id: 'imageSearch',
    since: '0.39.0',
    group: 'ai',
    icon: ImageIcon,
    links: [{ page: 'ai', name: 'zobel.ai.title' }],
  },
  {
    id: 'transcriptSync',
    since: '0.39.0',
    group: 'ai',
    icon: MicrophoneIcon,
    links: [{ page: 'ai', name: 'zobel.ai.title' }],
  },
  {
    id: 'autoTranscribe',
    since: '0.29.0',
    group: 'ai',
    icon: MicrophoneIcon,
    links: [{ page: 'ai', name: 'zobel.ai.title' }],
  },
  {
    id: 'bots',
    since: '0.29.0',
    group: 'chats',
    icon: PlugsIcon,
    links: [{ page: 'bots', name: 'zobel.bots.title' }],
  },
  {
    id: 'bottomBar',
    since: '0.29.0',
    group: 'phone',
    icon: DeviceMobileIcon,
    links: [{ setting: 'zobel-bottom-bar' }],
  },
  {
    id: 'discordServersAsSpaces',
    since: '0.31.0',
    group: 'chats',
    icon: DiscordLogoIcon,
    links: [{ setting: 'discordServersAsSpaces' }],
  },
  {
    id: 'reopenLastList',
    since: '0.18.0',
    group: 'phone',
    icon: ListBulletsIcon,
    links: [{ setting: 'reopenLastList' }],
  },
  {
    id: 'startInList',
    since: '0.6.0',
    group: 'phone',
    icon: HouseIcon,
    links: [{ setting: 'restoreLastRoom' }],
  },
  {
    id: 'focusComposer',
    since: '0.2.0',
    group: 'phone',
    icon: KeyboardIcon,
    links: [{ setting: 'focusComposerOnOpen' }],
  },
  {
    id: 'widget',
    since: '0.41.0',
    group: 'phone',
    icon: SquaresFourIcon,
    android: true,
    links: [{ setting: 'widgetChats' }],
  },
  { id: 'splitView', since: '0.1.0', group: 'phone', icon: SquareSplitHorizontalIcon, links: [] },
  {
    id: 'splashIcon',
    since: '0.18.0',
    group: 'phone',
    icon: DeviceMobileIcon,
    links: [{ setting: 'app-icon' }],
  },
  { id: 'keyboardGifs', since: '0.2.0', group: 'phone', icon: GifIcon, android: true, links: [] },
  {
    id: 'bridgedNotifications',
    since: '0.3.0',
    group: 'phone',
    icon: BellIcon,
    android: true,
    links: [],
  },
];

/** Compares two versions such as `0.18.0` by their numbers. */
export function compareVersions(left: string, right: string): number {
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/**
 * The newest release that brought something to this list: what came with it is marked as new.
 * Releases with fixes only leave the marks where they are.
 */
export function newestFeatureRelease(features: readonly ZobelFeature[] = ZOBEL_FEATURES): string {
  return features.reduce(
    (newest, feature) => (compareVersions(feature.since, newest) > 0 ? feature.since : newest),
    '0.0.0'
  );
}

export interface ResolvedLink {
  /** The page of the settings and, for a single setting, the row to scroll to and light up. */
  section: string;
  focus?: string;
  /** Translation key of what the link leads to. */
  name: string;
}

/**
 * Where a link leads, or `undefined` for a setting this device does not offer (the app icon on
 * the web) or one that no longer exists.
 */
export function resolveFeatureLink(
  link: FeatureLink,
  context?: SettingsContext
): ResolvedLink | undefined {
  if ('page' in link) return { section: link.page, name: link.name };
  for (const category of settingsCategories) {
    const target = settingsTargets(category).find((entry) => entry.key === link.setting);
    if (!target) continue;
    if (context && !(target.supported?.(context) ?? true)) return undefined;
    return {
      section: category.id,
      focus: target.focusId ?? settingFocusId(target.key),
      name: target.name,
    };
  }
  return undefined;
}

/** The path of a link inside the app, without the base path. */
export function featureLinkPath(link: ResolvedLink): `settings/${string}` {
  const query = link.focus === undefined ? '' : `?focus=${encodeURIComponent(link.focus)}`;
  return `settings/${link.section}${query}`;
}
