/**
 * A design made in Zobel's design editor, and the Sable theme it becomes.
 *
 * A design is a few base colours and a roundness, from which every shade of Sable's palette is
 * worked out, plus any value set by hand. It is stored as an ordinary Sable theme
 * (`custom-themes.svelte.ts`): the CSS sets Sable's variables, and its header carries the design
 * itself (`zobel-design:`), so the editor can open it again, also after an export and import.
 */

export type DesignKind = 'light' | 'dark';

export interface DesignBase {
  accent: string;
  background: string;
  text: string;
}

export interface Design {
  v: 1;
  name: string;
  kind: DesignKind;
  base: DesignBase;
  /** Multiplies every rounded corner; 1 is Sable's. */
  roundness: number;
  /** Values set by hand, by variable name without the dashes. */
  values: Record<string, string>;
  /** CSS of one's own, after the variables, for whatever no variable reaches. */
  css?: string;
}

/** Sable's own base colours, from `src/styles.css`. */
export const SABLE_BASE: Record<DesignKind, DesignBase> = {
  light: { accent: '#6e56cf', background: '#ffffff', text: '#18181b' },
  dark: { accent: '#bdb6ec', background: '#1b1a21', text: '#eae8f0' },
};

export function newDesign(kind: DesignKind, name: string): Design {
  return { v: 1, name, kind, base: { ...SABLE_BASE[kind] }, roundness: 1, values: {} };
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Red, green and blue from 0 to 255 of a `#rgb` or `#rrggbb` colour, or null. */
export function rgbOf(hex: string): [number, number, number] | null {
  const match = HEX.exec(hex.trim());
  if (!match) return null;
  const digits =
    match[1].length === 3 ? [...match[1]].map((digit) => digit + digit).join('') : match[1];
  return [0, 2, 4].map((at) => parseInt(digits.slice(at, at + 2), 16)) as [number, number, number];
}

/** WCAG relative luminance of a hex colour, 0 (black) to 1 (white). */
export function luminance(hex: string): number {
  const rgb = rgbOf(hex);
  if (!rgb) return 0.5;
  const [r, g, b] = rgb.map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Text on a coloured area: whichever of the two reads better on it. */
export function readableOn(fill: string, first: string, second: string): string {
  return contrast(fill, first) >= contrast(fill, second) ? first : second;
}

/** `amount` percent of `color` mixed into `into`. */
export function mix(color: string, amount: number, into: string): string {
  if (amount <= 0) return into;
  if (amount >= 100) return color;
  return `color-mix(in oklab, ${color} ${String(amount)}%, ${into})`;
}

const SAME = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A family of Sable's palette with its states, as variable names without the dashes. */
function family(name: string, main: boolean): string[] {
  const container = [
    `${name}-container`,
    `${name}-container-hover`,
    `${name}-container-active`,
    `${name}-container-line`,
    `${name}-on-container`,
  ];
  if (!main) return container;
  return [
    `${name}-main`,
    `${name}-main-hover`,
    `${name}-main-active`,
    `${name}-main-line`,
    `${name}-on-main`,
    ...container,
  ];
}

export const COLOR_FAMILIES = {
  bg: family('bg', false),
  surface: family('surface', false),
  'surface-var': family('surface-var', false),
  primary: family('primary', true),
  sec: family('sec', true),
  success: family('success', true),
  warn: family('warn', true),
  crit: family('crit', true),
} as const;

/**
 * Every shade worked out from the base colours. Only families whose base differs from Sable's are
 * worked out, so a new design looks exactly like Sable until something is changed; `everything`
 * works them all out, for the editor's picture, which cannot fall back on the page's own.
 */
export function derived(design: Design, everything = false): Record<string, string> {
  const { accent, background: bg, text } = design.base;
  const sable = SABLE_BASE[design.kind];
  const out: Record<string, string> = {};
  const backdropChanged = everything || !SAME(bg, sable.background) || !SAME(text, sable.text);
  const accentChanged = everything || !SAME(accent, sable.accent) || backdropChanged;

  if (backdropChanged) {
    const steps = (base: string, prefix: string, onText: string): void => {
      out[`${prefix}-container`] = base;
      out[`${prefix}-container-hover`] = mix(text, 6, base);
      out[`${prefix}-container-active`] = mix(text, 11, base);
      out[`${prefix}-container-line`] = mix(text, 17, base);
      out[`${prefix}-on-container`] = onText;
    };
    steps(bg, 'bg', text);
    steps(mix(text, 5, bg), 'surface', text);
    // A shade further off the background in the direction away from the text.
    const away = design.kind === 'dark' ? '#000000' : '#ffffff';
    steps(mix(away, 35, bg), 'surface-var', mix(accent, 30, text));
    const sec = mix(text, 60, bg);
    out['sec-main'] = sec;
    out['sec-main-hover'] = mix(text, 70, bg);
    out['sec-main-active'] = mix(text, 78, bg);
    out['sec-main-line'] = mix(text, 85, bg);
    out['sec-on-main'] = bg;
    out['sec-container'] = mix(text, 11, bg);
    out['sec-container-hover'] = mix(text, 15, bg);
    out['sec-container-active'] = mix(text, 19, bg);
    out['sec-container-line'] = mix(text, 24, bg);
    out['sec-on-container'] = text;
    out['shadow-color'] = design.kind === 'dark' ? 'rgb(0 0 0 / 40%)' : 'rgb(0 0 0 / 10%)';
  }
  if (accentChanged) {
    out['primary-main'] = accent;
    out['primary-main-hover'] = mix(bg, 12, accent);
    out['primary-main-active'] = mix(bg, 22, accent);
    out['primary-main-line'] = mix(bg, 32, accent);
    out['primary-on-main'] = readableOn(accent, bg, text);
    out['primary-container'] = mix(accent, 22, bg);
    out['primary-container-hover'] = mix(accent, 28, bg);
    out['primary-container-active'] = mix(accent, 34, bg);
    out['primary-container-line'] = mix(accent, 42, bg);
    out['primary-on-container'] = mix(accent, 15, text);
    out['focus-ring'] = `color-mix(in oklab, ${accent} 50%, transparent)`;
  }
  if (design.roundness !== 1) {
    const r = design.roundness;
    out.radius = `calc(var(--radii-400) * ${String(r)})`;
    out['radius-outer'] = `calc(var(--radii-400) * ${String(r)})`;
    out['zobel-bubble-radius'] = `calc(1.125rem * ${String(r)})`;
  }
  return out;
}

/** Every value the theme sets: worked out first, then those set by hand over them. */
/**
 * The variables of the editor's picture of a design: all its shades, since the picture sits in a
 * page that shows another theme, then the values set by hand.
 */
export function previewValues(design: Design): Record<string, string> {
  const values: Record<string, string> = { ...derived(design, true) };
  for (const [name, value] of Object.entries(design.values)) {
    if (value.trim() !== '' && safeValue(value)) values[name] = value.trim();
  }
  return values;
}

export function themeValues(design: Design): Record<string, string> {
  const values: Record<string, string> = { ...derived(design) };
  for (const [name, value] of Object.entries(design.values)) {
    if (value.trim() !== '' && safeValue(value)) values[name] = value.trim();
  }
  return values;
}

/** A value that can sit in a declaration without ending it or reaching out of the page. */
export function safeValue(value: string): boolean {
  return (
    value.length <= 200 &&
    !/[;{}<>\\]|\/\*|\*\/|\b(?:url|image|image-set|env|attr|expression)\s*\(/i.test(value)
  );
}

function encode(design: Design): string {
  const bytes = new TextEncoder().encode(JSON.stringify(design));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function decode(text: string): unknown {
  const padded = text.replaceAll('-', '+').replaceAll('_', '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  return JSON.parse(
    new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)))
  );
}

/** One header line without anything that could end the comment. */
const headerText = (value: string): string =>
  value
    .replace(/[\r\n]+/g, ' ')
    .replaceAll('*/', '* /')
    .trim();

/** The Sable theme of a design: header with its metadata and the design, then the variables. */
export function compileDesign(design: Design, author?: string): string {
  const values = themeValues(design);
  const lines = Object.entries(values).map(([name, value]) => `  --${name}: ${value};`);
  const header = [
    '/* @sable-theme',
    `name: ${headerText(design.name) || 'Zobel'}`,
    ...(author ? [`author: ${headerText(author)}`] : []),
    `kind: ${design.kind}`,
    'tags: zobel',
    `zobel-design: ${encode(design)}`,
    '*/',
  ];
  const own = ownCss(design.css);
  // As specific as Sable's own palettes (`:root.dark`), and later on the page, so it wins.
  return `${header.join('\n')}\n:root,\n:root.light,\n:root.dark,\n:root:not(.light) {\n${lines.join('\n')}\n}\n${own ? `\n/* Own CSS */\n${own}\n` : ''}`;
}

/** CSS of one's own, at most 64 KB; a theme is CSS anyway, it only must not end early. */
export function ownCss(css: string | undefined): string {
  // Sable takes a file with this marker for a tweak instead of a theme.
  return (css ?? '').slice(0, 65_536).replaceAll('@sable-tweak', '@sable-tweak-off').trim();
}

function isDesign(value: unknown): value is Design {
  if (typeof value !== 'object' || value === null) return false;
  const design = value as Partial<Design>;
  return (
    design.v === 1 &&
    typeof design.name === 'string' &&
    (design.kind === 'light' || design.kind === 'dark') &&
    typeof design.base === 'object' &&
    design.base !== null &&
    typeof design.base.accent === 'string' &&
    typeof design.base.background === 'string' &&
    typeof design.base.text === 'string' &&
    typeof design.roundness === 'number' &&
    typeof design.values === 'object' &&
    design.values !== null &&
    (design.css === undefined || typeof design.css === 'string')
  );
}

/** The design inside a theme the editor made, or null for any other theme. */
export function designOfTheme(css: string): Design | null {
  const line = /^\s*zobel-design:\s*([A-Za-z0-9_-]+)\s*$/m.exec(css);
  if (!line) return null;
  try {
    const design = decode(line[1]);
    if (!isDesign(design)) return null;
    const values: Record<string, string> = {};
    for (const [name, value] of Object.entries(design.values)) {
      if (/^[a-z0-9-]+$/.test(name) && typeof value === 'string' && safeValue(value)) {
        values[name] = value;
      }
    }
    return { ...design, roundness: Math.min(3, Math.max(0, design.roundness)), values };
  } catch {
    return null;
  }
}

/** A `:root` rule's selector, alone or with Sable's classes: `:root`, `:root.dark`, … */
const ROOT_SELECTOR = /^\s*(?::root(?:\.[\w-]+|:not\([^()]*\))*\s*,?\s*)+$/;

/**
 * A design from any theme file, to go on editing it: one exported from the editor comes back
 * whole; another theme gives its variables on `:root` as values set by hand, its own colours
 * of accent, background and text as base, and the rest of its CSS as CSS of one's own.
 * Rules inside `@media` and the like stay in that CSS as they are.
 */
export function designFromCss(css: string, name: string, kind: DesignKind): Design {
  const own = designOfTheme(css);
  if (own) return own;
  const design = newDesign(kind, name);
  const values: Record<string, string> = {};
  const rest: string[] = [];
  let depth = 0;
  let start = 0;
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (let at = 0; at < text.length; at++) {
    if (text[at] === '{') depth++;
    if (text[at] !== '}' || --depth !== 0) continue;
    const block = text.slice(start, at + 1);
    start = at + 1;
    const open = block.indexOf('{');
    const selector = block.slice(0, open);
    const body = block.slice(open + 1, -1);
    if (!ROOT_SELECTOR.test(selector) || body.includes('{')) {
      rest.push(block.trim());
      continue;
    }
    const leftover: string[] = [];
    for (const declaration of body.split(';')) {
      const variable = /^\s*--([a-z0-9-]+)\s*:\s*([\s\S]+?)\s*$/i.exec(declaration);
      if (variable && safeValue(variable[2])) values[variable[1].toLowerCase()] = variable[2];
      else if (declaration.trim() !== '') leftover.push(declaration.trim());
    }
    if (leftover.length > 0) rest.push(`${selector.trim()} {\n  ${leftover.join(';\n  ')};\n}`);
  }
  const tail = text.slice(start).trim();
  if (tail !== '') rest.push(tail);
  const hex = (token: string): string | undefined =>
    /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(values[token] ?? '') ? values[token] : undefined;
  design.base = {
    accent: hex('primary-main') ?? design.base.accent,
    background: hex('bg-container') ?? design.base.background,
    text: hex('bg-on-container') ?? design.base.text,
  };
  design.values = values;
  const extra = rest.join('\n\n').trim();
  if (extra !== '') design.css = extra;
  return design;
}
