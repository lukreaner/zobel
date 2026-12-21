/**
 * What Zobel's own Android plugin does outside the app (`plugins/tauri-plugin-zobel-home`): the
 * widget on the home screen, and the calendar's form for a new appointment.
 */
import { invoke } from '@tauri-apps/api/core';

import type { WidgetChats } from '#lib/settings/definitions.js';
import { isAndroid } from '#lib/platform/os.js';

import type { Appointment } from '../dates/ics.js';
import type { WidgetRow } from './widget-rows.js';

export function insertsAppointments(): boolean {
  return isAndroid();
}

/** Opens the calendar app's own form, filled in: nothing is saved before the reader does. */
export async function insertAppointment(entry: Appointment): Promise<void> {
  await invoke('plugin:zobel-home|insert_appointment', { ...entry });
}

/** Hands the widget its chats, and gets back the keys of the pictures it does not have. */
export async function updateWidget(update: {
  userId: string;
  show: WidgetChats;
  previews: boolean;
  chats: WidgetRow[];
}): Promise<string[]> {
  const { missing } = await invoke<{ missing: string[] }>('plugin:zobel-home|update_widget', {
    ...update,
  });
  return missing;
}

const PICTURE_SIZE = 128;

/** A picture small enough for the widget, whatever the server or the chat's owner made of it. */
async function shrunk(url: string): Promise<string> {
  const picture = await createImageBitmap(await (await fetch(url)).blob());
  try {
    const canvas = document.createElement('canvas');
    canvas.width = PICTURE_SIZE;
    canvas.height = PICTURE_SIZE;
    const side = Math.min(picture.width, picture.height);
    canvas
      .getContext('2d')
      ?.drawImage(
        picture,
        (picture.width - side) / 2,
        (picture.height - side) / 2,
        side,
        side,
        0,
        0,
        PICTURE_SIZE,
        PICTURE_SIZE
      );
    return canvas.toDataURL('image/png').split(',')[1] ?? '';
  } finally {
    picture.close();
  }
}

export async function putWidgetPicture(key: string, url: string): Promise<void> {
  await invoke('plugin:zobel-home|put_avatar', { key, image: await shrunk(url) });
}
