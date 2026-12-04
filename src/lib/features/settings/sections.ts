import type { Component } from 'svelte';
import InfoIcon from 'phosphor-svelte/lib/InfoIcon';
import KeyboardIcon from 'phosphor-svelte/lib/KeyboardIcon';
import SmileyIcon from 'phosphor-svelte/lib/SmileyIcon';
import LockKeyIcon from 'phosphor-svelte/lib/LockKeyIcon';
import UserCircleIcon from 'phosphor-svelte/lib/UserCircleIcon';
import SparkleIcon from 'phosphor-svelte/lib/SparkleIcon';
import ConfettiIcon from 'phosphor-svelte/lib/ConfettiIcon';
import RobotIcon from 'phosphor-svelte/lib/RobotIcon';

import {
  SETTINGS_ACCOUNT_SECTION,
  SETTINGS_DEVICES_SECTION,
  SETTINGS_EMOTES_SECTION,
} from '#lib/settings/registry.js';
import { supportsKeyboardShortcuts } from '#lib/platform/os.js';

import AccountSettings from './AccountSettings.svelte';
import AboutSettings from './AboutSettings.svelte';
import DevicesSettings from './DevicesSettings.svelte';
import EmoteSettings from '#lib/features/emotes/EmoteSettings.svelte';
import KeyboardSettings from './KeyboardSettings.svelte';
import AiSettings from '#lib/zobel/ai/AiSettings.svelte';
import BotManager from '#lib/features/zobel/bots/BotManager.svelte';
import ZobelFeatures from '#lib/zobel/ZobelFeatures.svelte';

export interface StandaloneSection {
  id: string;
  label: string;
  icon: Component;
  component: Component;
}

interface SettingsNavGroup {
  id: string;
  label?: string;
  sections: string[];
}

export const settingsNavGroups: SettingsNavGroup[] = [
  // Zobel: what it adds to Sable, first in the list (docs/zobel.md, "New in Zobel").
  { id: 'zobel', sections: ['zobel'] },
  {
    id: 'user',
    label: 'settings.navGroups.user',
    sections: [SETTINGS_ACCOUNT_SECTION, SETTINGS_DEVICES_SECTION, 'privacy', 'personas'],
  },
  {
    id: 'interface',
    label: 'settings.navGroups.interface',
    sections: [
      'appearance',
      'accessibility',
      'language',
      'sidebar',
      'composer',
      ...(supportsKeyboardShortcuts() ? ['keyboard'] : []),
      'media',
      SETTINGS_EMOTES_SECTION,
      'timeline',
      'desktop',
    ],
  },
  {
    id: 'behavior',
    label: 'settings.navGroups.behavior',
    sections: ['notifications', 'calls', 'search', 'ai', 'bots', 'developer'],
  },
  { id: 'about', sections: ['about'] },
];

const standaloneSections: StandaloneSection[] = [
  {
    id: 'zobel',
    label: 'zobel.features.title',
    icon: ConfettiIcon,
    component: ZobelFeatures,
  },
  {
    id: SETTINGS_ACCOUNT_SECTION,
    label: 'settings.account',
    icon: UserCircleIcon,
    component: AccountSettings,
  },
  {
    id: SETTINGS_EMOTES_SECTION,
    label: 'settings.emotes',
    icon: SmileyIcon,
    component: EmoteSettings,
  },
  {
    id: 'keyboard',
    label: 'settings.keyboard',
    icon: KeyboardIcon,
    component: KeyboardSettings,
  },
  {
    id: SETTINGS_DEVICES_SECTION,
    label: 'settings.security',
    icon: LockKeyIcon,
    component: DevicesSettings,
  },
  // Zobel: its own page for AI features (docs/zobel.md, "AI").
  {
    id: 'ai',
    label: 'zobel.ai.title',
    icon: SparkleIcon,
    component: AiSettings,
  },
  // Zobel: managing bridge bots (docs/zobel.md, "Bot management").
  {
    id: 'bots',
    label: 'zobel.bots.title',
    icon: RobotIcon,
    component: BotManager,
  },
  {
    id: 'about',
    label: 'settings.about',
    icon: InfoIcon,
    component: AboutSettings,
  },
];

export function findStandaloneSection(id: string | null): StandaloneSection | undefined {
  if (id === null) return undefined;

  return standaloneSections.find((section) => section.id === id);
}
