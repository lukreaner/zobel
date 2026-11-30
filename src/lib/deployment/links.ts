import { isTauri } from '@tauri-apps/api/core';
import { type as osType } from '@tauri-apps/plugin-os';

import type { RuntimeConfig } from '#lib/config/runtime-config.js';

import { deployment } from './deployment.js';

// AGPL: the source link must lead to this fork's code, not upstream's.
const SOURCE_URL = 'https://github.com/lukreaner/zobel';
const SABLE_DONATE_URL = 'https://opencollective.com/sable';
// Zobel's tracker is GitHub Issues. With no support room, "Report a problem" leads there.
const REPORT_URL = 'https://github.com/lukreaner/zobel/issues/new/choose';
// Zobel has no community rooms yet, and Sable's rooms are for Sable's own client.
const SABLE_SUPPORT_ROOM: string | null = null;
const SABLE_FEATURES_ROOM: string | null = null;
export const SABLE_PRIVACY_URL = 'https://sable.moe/privacy';
export const SABLE_UPDATE_MANIFEST_URL =
  'https://github.com/lukreaner/zobel/releases/latest/download/latest.json';

export type PolicyLink = { text: string; url: string };

export type ReportTarget = { kind: 'room'; room: string } | { kind: 'url'; url: string };

export function communityFeatures(config: RuntimeConfig = deployment()): boolean {
  return !config.hideCommunityLinks;
}

function community<T>(value: T, config: RuntimeConfig): T | null {
  return communityFeatures(config) ? value : null;
}

export function sourceUrl(config: RuntimeConfig = deployment()): string | null {
  return community(SOURCE_URL, config);
}

export function donateUrl(config: RuntimeConfig = deployment()): string | null {
  if (isTauri() && osType() === 'ios') return null;
  return community(SABLE_DONATE_URL, config);
}

export function supportRoom(config: RuntimeConfig = deployment()): string | null {
  return config.links.supportRoom ?? community(SABLE_SUPPORT_ROOM, config);
}

export function featuresRoom(config: RuntimeConfig = deployment()): string | null {
  return community(SABLE_FEATURES_ROOM, config);
}

export function privacyUrl(config: RuntimeConfig = deployment()): string {
  return config.links.privacy ?? SABLE_PRIVACY_URL;
}

export function helpUrl(config: RuntimeConfig = deployment()): string | null {
  return config.links.help;
}

export function bugReportUrl(config: RuntimeConfig = deployment()): string | null {
  return config.links.bugReport ?? community(REPORT_URL, config);
}

export function reportTarget(config: RuntimeConfig = deployment()): ReportTarget | null {
  const room = supportRoom(config);
  if (room !== null) return { kind: 'room', room };
  const url = bugReportUrl(config);
  return url === null ? null : { kind: 'url', url };
}

export function termsLinks(config: RuntimeConfig = deployment()): readonly PolicyLink[] {
  return config.links.terms;
}
