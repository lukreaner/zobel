import { expect, test } from 'vitest';

import { hasListBehind, MOBILE_TAB_PATHS, tabOf } from './mobile-navigation';

test('each bottom tab has its own transition, including bookmarks and alerts', () => {
  const tabs = [...MOBILE_TAB_PATHS].map(tabOf);
  expect(new Set(tabs).size).toBe(MOBILE_TAB_PATHS.size);
  expect(tabs.every((tab) => tab > 0)).toBe(true);
  expect(tabOf('/profile/edit')).toBe(tabOf('/profile'));
  expect(tabOf('/rooms-preview')).toBe(-1);
  expect(tabOf('/home/room')).toBe(0);
  expect(tabOf('/space/team/room')).toBe(0);
});

test('only a room shown over the list has that list as its back destination', () => {
  expect(hasListBehind({ mobileDrawer: 'closed', mobileDrawerBack: true })).toBe(true);
  expect(hasListBehind({ mobileDrawer: 'open', mobileDrawerBack: true })).toBe(false);
  expect(hasListBehind({ tabBack: true })).toBe(false);
  expect(hasListBehind({})).toBe(false);
});
