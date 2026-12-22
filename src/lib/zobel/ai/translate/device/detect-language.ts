/**
 * Guesses the language a message is written in, on the device: by its script, by letters only
 * few languages have, and by their commonest words. Messages are short, so this can be wrong;
 * the reader can say what it is (`MessageTranslation.svelte`).
 */

/** Scripts that name their language, or the few that share it. */
const SCRIPTS: readonly (readonly [pattern: RegExp, language: string])[] = [
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/gu, 'ja'],
  [/\p{Script=Hangul}/gu, 'ko'],
  [/\p{Script=Han}/gu, 'zh'],
  [/\p{Script=Greek}/gu, 'el'],
  [/\p{Script=Hebrew}/gu, 'he'],
  [/\p{Script=Arabic}/gu, 'ar'],
  [/\p{Script=Devanagari}/gu, 'hi'],
  [/\p{Script=Cyrillic}/gu, 'ru'],
];

/** Letters and what they say: strongly where hardly another language has them. */
const LETTERS: Record<string, string> = {
  de: 'ßäöü',
  sv: 'åäö',
  da: 'æøå',
  no: 'æøå',
  fi: 'äö',
  nl: 'ĳ',
  fr: 'çêèàùœîôûë',
  es: 'ñ¿¡áíóú',
  pt: 'ãõçâêáéó',
  it: 'òàùìè',
  pl: 'łąęśżźćń',
  cs: 'řěůžščýď',
  ro: 'șțăâîşţ',
  hu: 'őűáéöü',
  tr: 'ığşçöü',
};
const TELLING: Record<string, string> = {
  de: 'ß',
  sv: '',
  da: '',
  no: '',
  fi: '',
  nl: 'ĳ',
  fr: 'œùûëê',
  es: 'ñ¿¡',
  pt: 'ãõ',
  it: 'òì',
  pl: 'łąęśżźćń',
  cs: 'řěů',
  ro: 'șțăşţ',
  hu: 'őű',
  tr: 'ığ',
};

const WORDS: Record<string, string> = {
  de: 'ich du er sie es wir ihr und oder aber nicht kein ja nein der die das ein eine den dem mit für von zu im am auf ist sind war hast habe hat wie was wo wann noch schon auch mal nur dann bis heute morgen danke bitte gut mir dir mich dich',
  en: 'i you he she it we they and or but not no yes the a an with for of to in on at is are was have has had do does how what where when still also just then until today tomorrow thanks please good me my your this that be ok see lol hey up so if can will',
  fr: "je tu il elle nous vous ils et ou mais ne pas non oui le la les un une des du avec pour de au aux est sont était j'ai as a comment quoi où quand encore aussi juste demain merci bien moi toi ce cette que qui on d'accord c'est ça sur dans soir",
  es: 'yo tú él ella nosotros y o pero no sí si el la los las un una con para de del al en es son era he has ha cómo qué que dónde cuándo todavía también hoy mañana gracias bien bueno vale me te mi tu este esta por luego nos vemos hola más muy',
  it: 'io tu lui lei noi voi e o ma non sì il lo la gli le un una con per di del da al in è sono era ho hai ha come cosa dove quando ancora anche oggi domani grazie bene mi ti che questo questa ci vediamo dopo ciao più molto sera',
  pt: 'eu você ele ela nós e ou mas não sim o a os as um uma com para de do da no na em é são era tenho tem como que onde quando ainda também hoje amanhã obrigado obrigada bem me te meu isso esta à por até mais muito oi',
  nl: 'ik jij je hij zij ze wij we en of maar niet geen ja nee de het een met voor van naar in op is zijn was heb hebt heeft hoe wat waar wanneer nog ook maar dan tot vandaag morgen dank bedankt goed mij ons kom kun wil dat dit er bij eten straks',
  sv: 'jag du han hon det vi ni och eller men inte ingen ja nej en ett den med för av till i på är var har hur vad när ännu också bara idag imorgon tack bra mig dig kommer kväll vill kan som så ses vart här',
  da: 'jeg du han hun det vi og eller men ikke ingen ja nej en et den med for af til i på er var har hvordan hvad hvor hvornår endnu også bare dag morgen tak godt mig dig kommer aften vil kan som så ses her lige',
  no: 'jeg du han hun det vi og eller men ikke ingen ja nei en et den med for av til i på er var har hvordan hva hvor når ennå også bare dag morgen takk bra meg deg kommer kveld vil kan som så ses her litt',
  fi: 'minä sinä hän me te ja tai mutta ei en on oli ovat kanssa mitä missä milloin vielä myös vain tänään huomenna kiitos hyvä kyllä joo se tämä että kun niin olen olet meille teille moi nähdään',
  pl: 'ja ty on ona my i lub ale nie tak z dla od do w na jest są był mam masz ma jak co gdzie kiedy jeszcze też tylko dziś jutro dzięki dziękuję dobrze mnie cię to ten się że czy wieczorem zobaczenia o po',
  cs: 'já ty on ona my a nebo ale ne ano s pro od do v na je jsou byl mám máš má jak co kde kdy ještě také jen dnes zítra díky děkuji dobře mě tě to ten se že jo večer ahoj už tak uvidíme',
  ro: 'eu tu el ea noi și sau dar nu da cu pentru de la în pe este e sunt era am ai are cum ce unde când încă doar azi mâine mulțumesc bine mă te să vii seară pa că mai',
  hu: 'én te ő mi és vagy de nem igen egy a az van volt vagyok hogy hol mikor még is csak ma holnap köszönöm köszi jó este jössz ide szia mit meg el majd',
  tr: 've veya ama değil evet hayır bir bu şu o ben sen biz siz ile için mi mı mu mü ne nasıl nasılsın nerede zaman daha sadece bugün yarın akşam teşekkürler teşekkür iyi tamam var yok görüşürüz naber bana sana bize gel çok da de',
};
const COMMON = new Map(
  Object.entries(WORDS).map(([language, words]) => [language, new Set(words.split(' '))])
);

export const DETECTED: readonly string[] = [
  ...Object.keys(WORDS),
  ...SCRIPTS.map(([, language]) => language),
  'uk',
  'fa',
];

function byScript(text: string): string | null {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (letters === 0) return null;
  for (const [pattern, language] of SCRIPTS) {
    // A few signs are enough for Japanese, whose sentences are half Chinese characters.
    const share = (text.match(pattern)?.length ?? 0) / letters;
    if (share < (language === 'ja' ? 0.1 : 0.5)) continue;
    if (language === 'ru' && /[іїєґ]/i.test(text)) return 'uk';
    if (language === 'ar' && /[پچژگ]/.test(text)) return 'fa';
    return language;
  }
  return null;
}

/** The likeliest languages first; `except` is the reader's own, which needs no translation. */
export function guessLanguages(text: string, except: string): string[] {
  const plain = text.replace(/https?:\/\/\S+|[@#]\S+/g, ' ').toLowerCase();
  const script = byScript(plain);
  if (script) return script === except ? [] : [script];
  const words = plain.match(/[\p{L}'’]+/gu)?.map((word) => word.replaceAll('’', "'")) ?? [];
  if (words.length === 0) return [];
  return [...COMMON]
    .filter(([language]) => language !== except)
    .map(([language, common]): [string, number] => {
      const known = words.filter((word) => common.has(word)).length / words.length;
      const has = (letters: string): boolean =>
        [...letters].some((letter) => plain.includes(letter));
      return [
        language,
        known +
          (has(LETTERS[language] ?? '') ? 0.15 : 0) +
          (has(TELLING[language] ?? '') ? 0.6 : 0),
      ];
    })
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([language]) => language);
}
