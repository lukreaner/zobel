/**
 * What Zobel's own Android plugin does outside the app (`plugins/tauri-plugin-zobel-home`): the
 * widgets on the home screen, and the calendar's form for a new appointment.
 */
import { invoke } from '@tauri-apps/api/core';

import { isAndroid } from '#lib/platform/os.js';

import type { Appointment } from '../dates/ics.js';

export function insertsAppointments(): boolean {
  return isAndroid();
}

/** Opens the calendar app's own form, filled in: nothing is saved before the reader does. */
export async function insertAppointment(entry: Appointment): Promise<void> {
  await invoke('plugin:zobel-home|insert_appointment', { ...entry });
}
