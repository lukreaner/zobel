import { canChooseSync, type Preferences } from './definitions.js';
import { settingsCategories } from './registry.js';

type Choice = { key: keyof Preferences; name: string };

// Custom panels and context menus do not register individual preference rows.
const extra: Record<string, Choice[]> = {
  appearance: [
    { key: 'quickCss', name: 'settings.quickCss' },
    { key: 'chatBackgroundImage', name: 'settings.chatBackground' },
    { key: 'chatBackgroundColor', name: 'settings.chatBackgroundColor' },
    { key: 'fontFamily', name: 'settings.fontFamily' },
    { key: 'fontFamilyMono', name: 'settings.fontFamilyMono' },
    { key: 'codeLigatures', name: 'settings.codeLigatures' },
    { key: 'roomBannerHeight', name: 'zobel.sync.bannerHeight' },
    { key: 'loadingAnimal', name: 'zobel.sync.loadingAnimal' },
  ],
  sidebar: [
    { key: 'bottomBarTabs', name: 'zobel.bottomBar.title' },
    { key: 'roomSort', name: 'zobel.sync.roomSort' },
    { key: 'directSort', name: 'zobel.sync.directSort' },
    { key: 'spaceSort', name: 'zobel.sync.spaceSort' },
  ],
  timeline: [
    { key: 'doubleTapReaction', name: 'settings.doubleTapReaction' },
    { key: 'trustedLinkDomains', name: 'settings.trustedLinkDomains' },
    { key: 'memberSort', name: 'zobel.sync.memberSort' },
  ],
  composer: [{ key: 'composerButtonOrder', name: 'zobel.sync.composerOrder' }],
  personas: [
    { key: 'personaGrid', name: 'zobel.sync.personaGrid' },
    { key: 'personaAlternateAvatar', name: 'zobel.sync.personaAvatar' },
  ],
  privacy: [
    { key: 'presence', name: 'zobel.sync.presence' },
    { key: 'presenceStatusMessage', name: 'zobel.sync.statusMessage' },
  ],
  notifications: [
    { key: 'badgeDefaultDirect', name: 'zobel.sync.directBadge' },
    { key: 'badgeDefaultGroup', name: 'zobel.sync.groupBadge' },
  ],
  calls: [{ key: 'callServiceUrl', name: 'settings.callServiceUrl' }],
};

export const syncGroups = settingsCategories
  .map(({ id, name, icon, items }) => ({
    id,
    name,
    icon,
    choices: [...items, ...(extra[id] ?? [])].filter(({ key }) => canChooseSync(key)),
  }))
  .filter((group) => group.choices.length);
