// @vitest-environment happy-dom

import { screen, within } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { core } from '#lib/core/__mocks__/context.js';
import CalendarPage from '#lib/features/calendar/CalendarPage.svelte';
import { renderWithTooltips } from '#lib/test-support/render-with-tooltips.js';

vi.mock('#lib/core/context.js');
vi.mock('#lib/rooms/room-list.svelte.js', () => ({
  useRoomList: () => ({ rooms: [] }),
  findRoomByPathId: () => undefined,
}));
vi.mock('#lib/features/room/room-navigation.js', () => ({
  backToRoomList: vi.fn(),
  trackRoomEntry: vi.fn(),
}));

vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date(2026, 11, 26, 12, 10));
core.session = { user_id: '@a:x' };
const calendar = core.rpc.calendar;
const button = (name: string) => screen.getByRole('button', { name });

test.each(['Edit', 'Delete'])(
  '%s only offers the whole series for an unsupported rule',
  async (action) => {
    const user = userEvent.setup();
    calendar.subscribe.mockResolvedValue({subscription: 1, failed: false, calendar: {
      entries: [
        {
          event_id: '$a',
          timestamp: 0,
          sender: '@a:x',
          event: {
            title: 'Training',
            uid: 'a',
            start: '2026-12-27T09:00:00',
            recurrenceRules: [{ frequency: 'weekly', byHour: [9] }],
          },
        },
      ],
      rsvps: [],
    }});
    renderWithTooltips(CalendarPage, { roomId: '!cal:x' });
    await user.click(await screen.findByRole('button', { name: action }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText(/only change the whole series/)).toBeInTheDocument();
    expect(dialog.getAllByRole('button').map((node) => node.textContent?.trim())).toEqual([
      'All events in the series',
      'Cancel',
    ]);
    await user.keyboard('{Escape}');
    expect(calendar.saveEvent).not.toHaveBeenCalled();
    expect(core.rpc.messages.redact).not.toHaveBeenCalled();
  }
);

test('the header plus uses the selected outside day and saving switches months', async () => {
  const user = userEvent.setup();
  calendar.subscribe.mockResolvedValue({subscription: 1, failed: false, calendar: { entries: [], rsvps: [] }});
  calendar.saveEvent.mockResolvedValue(null);
  renderWithTooltips(CalendarPage, { roomId: '!cal:x' });
  await user.click(button('Month'));
  const next = new Date(2027, 0, 2);
  const cell = () =>
    screen.getByRole('gridcell', {
      name: next.toLocaleDateString(undefined, { dateStyle: 'full' }),
    });
  await user.click(cell());
  await user.click(button('New event'));
  await user.type(await screen.findByRole('textbox', { name: 'Title' }), 'Training');
  await user.click(button('Save'));
  await vi.waitFor(() => {
    expect(calendar.saveEvent).toHaveBeenCalledWith(
      expect.objectContaining({ event: expect.objectContaining({ start: '2027-01-02T09:00:00' }) })
    );
    expect(cell()).toHaveAttribute('aria-selected', 'true');
    expect(cell()).not.toHaveClass('outside');
  });
});
