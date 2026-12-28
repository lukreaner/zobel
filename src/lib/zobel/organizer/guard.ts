import type { Guard } from './books.svelte.js';

export function possibleAddress(body: string) {
  return /(?:\b\d{5}\s+\p{Lu}[\p{L}-]+|\p{L}+(?:straße|strasse|str\.?|weg|platz|allee|gasse|ring|damm|ufer)\s+\d{1,5}\p{L}?\b|\b\d{1,5}\s+[\p{L} .'-]{2,45}\s(?:st(?:reet)?|road|avenue|ave|lane|drive|blvd)\b)/iu.test(
    body
  );
}
export function hints(settings: Guard, body: string, count: number, switched: boolean) {
  const reasons: ('missing' | 'addressFound' | 'transition')[] = [];
  if (settings.group && switched) reasons.push('transition');
  if (
    settings.attachment &&
    count === 0 &&
    /(?:\b(?:anbei|im anhang|angehängt|beigefügt|attached|attachment|attaching)\b|hier (?:ist|sind) (?:das|der|die) (?:foto|datei|dokument|bild|pdf|rechnung))/iu.test(
      body
    ) &&
    !/(?:https?:\/\/|kein(?:e|en)? anhang|ohne anhang|no attachment)/iu.test(body)
  )
    reasons.push('missing');
  if (settings.address && possibleAddress(body)) reasons.push('addressFound');
  return reasons;
}
let last: { account: string; room: string; direct: boolean; warnUntil: number } | undefined;
export function enteredRoom(account: string, room: string, direct: boolean, now = Date.now()) {
  if (last?.room === room && last.account === account) return;
  const warn = last?.account === account && last.direct && !direct;
  last = { account, room, direct, warnUntil: warn ? now + 120000 : 0 };
}
export function justSwitched(account: string, room: string, now = Date.now()) {
  return last?.account === account && last.room === room && last.warnUntil > now;
}
export function acknowledgeRoom(account: string, room: string) {
  if (last?.account === account && last.room === room) last.warnUntil = 0;
}
