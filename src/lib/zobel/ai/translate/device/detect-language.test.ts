import { expect, test } from 'vitest';

import { guessLanguages } from './detect-language';

test.each([
  ['tr', 'Yarın akşam bize gelir misin?'],
  ['tr', 'tamam görüşürüz'],
  ['tr', 'naber nasılsın'],
  ['en', 'hey are you still up for the cinema?'],
  ['en', 'ok see you'],
  ['en', 'Thanks!'],
  ['es', '¿Vienes mañana al cine?'],
  ['es', 'vale nos vemos luego'],
  ['fr', 'Tu viens demain soir ?'],
  ['fr', 'd’accord à demain'],
  ['it', 'Vieni domani sera da noi?'],
  ['it', 'ci vediamo dopo'],
  ['nl', 'Kom je morgenavond bij ons eten?'],
  ['pl', 'Przyjdziesz jutro wieczorem?'],
  ['pl', 'do zobaczenia'],
  ['ru', 'Ты придёшь завтра вечером?'],
  ['uk', 'Ти прийдеш завтра ввечері?'],
  ['sv', 'Kommer du imorgon kväll?'],
  ['da', 'Kommer du i morgen aften?'],
  ['no', 'Kommer du i morgen kveld?'],
  ['pt', 'Você vem amanhã à noite?'],
  ['ro', 'Vii mâine seară la noi?'],
  ['ar', 'هل ستأتي غدا مساء؟'],
  ['ja', '明日の夜来ますか？'],
  ['zh', '你明天晚上来吗？'],
  ['ko', '내일 저녁에 올래?'],
  ['cs', 'Přijdeš zítra večer?'],
  ['hu', 'Jössz holnap este?'],
  ['el', 'Θα έρθεις αύριο το βράδυ;'],
  ['fi', 'Tuletko huomenna meille?'],
])('%s: %s', (language, text) => {
  expect(guessLanguages(text, 'de')[0]).toBe(language);
});

test('the reader’s own language is never the answer, and nothing is guessed from nothing', () => {
  expect(guessLanguages('Kommst du morgen mit ins Kino?', 'de')).not.toContain('de');
  expect(guessLanguages('Kommst du morgen mit ins Kino?', 'en')[0]).toBe('de');
  expect(guessLanguages('🎬 https://example.org/the', 'de')).toEqual([]);
});
