// @vitest-environment happy-dom

import { render, screen } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

vi.mock('#lib/i18n.js', () => import('#lib/test-support/i18n.js'));

import { rememberScheduleChoice } from '#lib/zobel/scheduled/choices.svelte.js';

import ZobelScheduleSheet from './ZobelScheduleSheet.svelte';

beforeEach(() => {
  rememberScheduleChoice({ keeper: 'device', cancelOnNew: false });
});

function sheet(props: Partial<Parameters<typeof render>[1] & object> = {}) {
  const onSchedule = vi.fn();
  render(ZobelScheduleSheet, {
    open: true,
    empty: false,
    hasAttachments: false,
    server: 'none',
    onSchedule,
    ...props,
  });
  return onSchedule;
}

test('without the server, this device sends the message', async () => {
  const user = userEvent.setup();
  const onSchedule = sheet({ server: 'none' });

  expect(await screen.findByRole('radio', { name: 'zobel.schedule.keeperServer' })).toBeDisabled();
  expect(screen.getByText('zobel.schedule.keeperServerMissing')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /zobel\.schedule\.hour/ }));

  expect(onSchedule).toHaveBeenCalledWith(expect.any(Number), {
    keeper: 'device',
    cancelOnNew: false,
  });
});

test('in an encrypted chat on a server that only schedules unencrypted, the reader is warned, and may', async () => {
  const user = userEvent.setup();
  const onSchedule = sheet({ server: 'unencrypted' });

  await user.click(await screen.findByRole('radio', { name: 'zobel.schedule.keeperServer' }));
  expect(screen.getByText('zobel.schedule.serverUnencrypted')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /zobel\.schedule\.tomorrow/ }));

  expect(onSchedule).toHaveBeenCalledWith(expect.any(Number), {
    keeper: 'server',
    cancelOnNew: false,
  });
});

test('where the server schedules encrypted, it says who cannot read it', async () => {
  const user = userEvent.setup();
  sheet({ server: 'encrypted' });

  await user.click(await screen.findByRole('radio', { name: 'zobel.schedule.keeperServer' }));
  expect(screen.getByText('zobel.schedule.serverEncrypted')).toBeInTheDocument();
  expect(screen.queryByText('zobel.schedule.serverUnencrypted')).not.toBeInTheDocument();
});

test('files are not scheduled in an encrypted chat', async () => {
  sheet({ server: 'encrypted', hasAttachments: true });

  expect(await screen.findByText('zobel.schedule.filesNotHere')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /zobel\.schedule\.hour/ })).toBeDisabled();
});

test('files go through the server of an unencrypted chat', async () => {
  const user = userEvent.setup();
  const onSchedule = sheet({ server: 'open', hasAttachments: true });

  await user.click(await screen.findByRole('button', { name: /zobel\.schedule\.hour/ }));
  expect(onSchedule).toHaveBeenCalledWith(expect.any(Number), {
    keeper: 'server',
    cancelOnNew: false,
  });
});

test('"cancel on new message" goes along with the time', async () => {
  const user = userEvent.setup();
  const onSchedule = sheet();

  await user.click(await screen.findByRole('switch', { name: /zobel\.schedule\.cancelOnNew/ }));
  await user.click(screen.getByRole('button', { name: /zobel\.schedule\.nextWeek/ }));
  expect(onSchedule).toHaveBeenCalledWith(expect.any(Number), {
    keeper: 'device',
    cancelOnNew: true,
  });
});
