// @vitest-environment happy-dom

import { render, screen } from '@testing-library/svelte';
import { expect, test, vi } from 'vitest';

import DeleteMessageDialog from '#lib/features/room/messages/DeleteMessageDialog.svelte';
import { preferences } from '#lib/settings/preferences.svelte.js';

test.each([true, false])('warns about copies with local retention set to %s', async (enabled) => {
  const previous = preferences.keepDeletedMessages;
  try {
    preferences.keepDeletedMessages = enabled;
    render(DeleteMessageDialog, {
      open: true,
      description: 'Remove selected messages?',
      onConfirm: vi.fn(),
    });
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Remove selected messages?');
    expect(dialog).toHaveTextContent('Other devices that already displayed');
    expect(dialog.textContent?.includes('up to 30 days')).toBe(enabled);
    expect(dialog.textContent?.includes('Settings → Privacy')).toBe(enabled);
  } finally {
    preferences.keepDeletedMessages = previous;
  }
});
