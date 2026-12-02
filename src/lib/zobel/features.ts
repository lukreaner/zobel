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
import ArrowsOutLineVerticalIcon from 'phosphor-svelte/lib/ArrowsOutLineVerticalIcon';
import BellIcon from 'phosphor-svelte/lib/BellIcon';
import ChatsCircleIcon from 'phosphor-svelte/lib/ChatsCircleIcon';
import ChecksIcon from 'phosphor-svelte/lib/ChecksIcon';
import ClockCounterClockwiseIcon from 'phosphor-svelte/lib/ClockCounterClockwiseIcon';
import EyeIcon from 'phosphor-svelte/lib/EyeIcon';
import GifIcon from 'phosphor-svelte/lib/GifIcon';
import HandTapIcon from 'phosphor-svelte/lib/HandTapIcon';
import HouseIcon from 'phosphor-svelte/lib/HouseIcon';
import KeyboardIcon from 'phosphor-svelte/lib/KeyboardIcon';
import MagnifyingGlassIcon from 'phosphor-svelte/lib/MagnifyingGlassIcon';
import MicrophoneIcon from 'phosphor-svelte/lib/MicrophoneIcon';
import PlugsIcon from 'phosphor-svelte/lib/PlugsIcon';
import SmileyIcon from 'phosphor-svelte/lib/SmileyIcon';
import SquareSplitHorizontalIcon from 'phosphor-svelte/lib/SquareSplitHorizontalIcon';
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
  {
    id: 'messengerLook',
    group: 'look',
    icon: ChatsCircleIcon,
    links: [{ setting: 'chatLook' }, { setting: 'chatLookMenu' }],
  },
  { id: 'chatFaces', group: 'look', icon: SmileyIcon, links: [{ setting: 'chatLook' }] },
  {
    id: 'appIcons',
    group: 'look',
    icon: AppWindowIcon,
    android: true,
    links: [{ setting: 'app-icon' }],
  },
  { id: 'motion', group: 'motion', icon: HandTapIcon, links: [{ setting: 'zobelMotion' }] },
  {
    id: 'keyboardMotion',
    group: 'motion',
    icon: KeyboardIcon,
    android: true,
    links: [{ setting: 'keyboardMotion' }],
  },
  {
    id: 'messagePhysics',
    group: 'motion',
    icon: WaveSineIcon,
    links: [{ setting: 'messagePhysics' }],
  },
  { id: 'edgeStretch', group: 'motion', icon: ArrowsOutLineVerticalIcon, links: [] },
  {
    id: 'manualReadReceipts',
    group: 'chats',
    icon: EyeIcon,
    links: [{ setting: 'manualReadReceipts' }],
  },
  {
    id: 'hideBridgeMessages',
    group: 'chats',
    icon: PlugsIcon,
    links: [{ setting: 'hideBridgeMessages' }],
  },
  {
    id: 'chatListStatus',
    group: 'chats',
    icon: ChecksIcon,
    links: [{ setting: 'chatListStatus' }],
  },
  { id: 'searchChats', group: 'chats', icon: MagnifyingGlassIcon, links: [] },
  {
    id: 'changelog',
    group: 'more',
    icon: ClockCounterClockwiseIcon,
    links: [{ page: 'about', name: 'settings.about' }],
  },
  {
    id: 'voiceToText',
    group: 'ai',
    icon: MicrophoneIcon,
    links: [{ page: 'ai', name: 'zobel.ai.title' }],
  },
  {
    id: 'startInList',
    group: 'phone',
    icon: HouseIcon,
    links: [{ setting: 'reopenLastList' }, { setting: 'restoreLastRoom' }],
  },
  {
    id: 'focusComposer',
    group: 'phone',
    icon: KeyboardIcon,
    links: [{ setting: 'focusComposerOnOpen' }],
  },
  { id: 'splitView', group: 'phone', icon: SquareSplitHorizontalIcon, links: [] },
  { id: 'keyboardGifs', group: 'phone', icon: GifIcon, android: true, links: [] },
  { id: 'bridgedNotifications', group: 'phone', icon: BellIcon, android: true, links: [] },
];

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
