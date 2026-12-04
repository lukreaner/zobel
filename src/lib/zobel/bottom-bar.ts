/**
 * The phone's bottom bar: which pages it offers between "Chats" at its start and the account
 * at its end, in the reader's order (Settings → Sidebar → "Bottom bar"). Kept in the setting
 * `bottomBarTabs` as a comma-separated list, as Sable's list settings only hold the composer's
 * buttons; without the setting the bar is Sable's (search the app, inbox).
 */
import type { Component } from 'svelte';
import { resolve } from '$app/paths';
import BellIcon from 'phosphor-svelte/lib/BellIcon';
import BookmarkSimpleIcon from 'phosphor-svelte/lib/BookmarkSimpleIcon';
import ChatsIcon from 'phosphor-svelte/lib/ChatsIcon';
import ListMagnifyingGlassIcon from 'phosphor-svelte/lib/ListMagnifyingGlassIcon';
import RobotIcon from 'phosphor-svelte/lib/RobotIcon';

import { preferences } from '#lib/settings/preferences.svelte.js';

export const BOTTOM_TABS = ['navigate', 'inbox', 'bookmarks', 'bots'] as const;
export type BottomTab = (typeof BOTTOM_TABS)[number];
export const DEFAULT_BOTTOM_TABS = 'navigate,inbox';

export interface BottomTool {
  href: string;
  icon: Component;
  label: string;
}

/** The tabs a stored value names, known ones once each, in its order. */
export function parseBottomTabs(value: string): BottomTab[] {
  const tabs: BottomTab[] = [];
  for (const entry of value.split(',')) {
    const tab = BOTTOM_TABS.find((known) => known === entry.trim());
    if (tab && !tabs.includes(tab)) tabs.push(tab);
  }
  return tabs;
}

export function bottomTabs(): BottomTab[] {
  return parseBottomTabs(preferences.bottomBarTabs);
}

export function toolOf(tab: BottomTab): BottomTool {
  switch (tab) {
    case 'navigate':
      return {
        href: resolve('/(app)/navigate'),
        icon: ListMagnifyingGlassIcon,
        label: 'shortcuts.paletteTitle',
      };
    case 'inbox':
      return { href: resolve('/(app)/inbox'), icon: BellIcon, label: 'nav.inbox' };
    case 'bookmarks':
      return {
        href: resolve('/(app)/bookmarks'),
        icon: BookmarkSimpleIcon,
        label: 'inbox.bookmarks',
      };
    case 'bots':
      return { href: resolve('/(app)/bots'), icon: RobotIcon, label: 'zobel.bots.title' };
  }
}

/** The bar's pages: "Chats" first, then the chosen ones. */
export function bottomBarTools(messagesHref: string): BottomTool[] {
  return [
    { href: messagesHref, icon: ChatsIcon, label: 'nav.messages' },
    ...bottomTabs().map(toolOf),
  ];
}
