/**
 * What the reader chose last in the sheet that schedules a message: whether the server or this
 * device sends it, and whether it is dropped when someone else writes first. Kept on the device,
 * and handed from the sheet to the send of the composer that it opened from.
 */
import { readJson, writeJson } from '#lib/platform/local-json.js';

export type ScheduleKeeper = 'server' | 'device';

export interface ScheduleChoice {
  keeper: ScheduleKeeper;
  cancelOnNew: boolean;
}

const STORAGE_KEY = 'zobel-schedule-choice';

function parseChoice(value: unknown): ScheduleChoice {
  const body =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return {
    keeper: body.keeper === 'server' ? 'server' : 'device',
    cancelOnNew: body.cancelOnNew === true,
  };
}

export const scheduleChoice = $state<ScheduleChoice>(
  readJson(STORAGE_KEY, parseChoice, { keeper: 'device', cancelOnNew: false })
);

export function rememberScheduleChoice(choice: ScheduleChoice): void {
  scheduleChoice.keeper = choice.keeper;
  scheduleChoice.cancelOnNew = choice.cancelOnNew;
  writeJson(STORAGE_KEY, { ...choice }, '[zobel] schedule choice not stored');
}

/**
 * Who keeps a message, given what the reader chose and what the chat allows: the server only
 * schedules where it supports delayed events (MSC4140) and the chat is not encrypted, since
 * Sable's delayed event would go out unencrypted.
 */
export function keeperFor(chosen: ScheduleKeeper, serverPossible: boolean): ScheduleKeeper {
  return chosen === 'server' && serverPossible ? 'server' : 'device';
}
