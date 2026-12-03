/**
 * Everything the design editor can set, by section: practically every variable of Sable's design
 * (`src/styles.css`) and Zobel's own. Left out are those the system sets (safe areas, the
 * keyboard), the order of layers, and motion, so that "Reduce motion" keeps working.
 *
 * Labels are keys under `zobel.designer` in Zobel's locales. Steps of a scale (`space-300`,
 * `radii-400`, …) are named by a pattern with their number.
 */
import { COLOR_FAMILIES } from './design.js';

/**
 * How a value is set: a colour; a length in pixels; a plain number; a font; a font size in rem
 * that still follows the text size of the accessibility settings; or CSS as it is (shadows).
 */
export type OptionKind = 'color' | 'length' | 'number' | 'font' | 'fontsize' | 'text';

export interface DesignOption {
  /** The variable, without the dashes. */
  token: string;
  /** Translation key of its name, or of its family. */
  label: string;
  /** Values for the name's pattern, such as the step of a scale. */
  values?: Record<string, string>;
  /** Translation key of the state within a family, shown after its name. */
  state?: string;
  kind: OptionKind;
  /** Without a range the slider reaches from 0 to three times the value it starts at. */
  min?: number;
  max?: number;
  step?: number;
}

export interface DesignSection {
  id: string;
  label: string;
  hint: string;
  options: DesignOption[];
}

const STATE_OF: Record<string, string> = {
  main: 'state.main',
  'main-hover': 'state.mainHover',
  'main-active': 'state.mainActive',
  'main-line': 'state.mainLine',
  'on-main': 'state.onMain',
  container: 'state.container',
  'container-hover': 'state.containerHover',
  'container-active': 'state.containerActive',
  'container-line': 'state.containerLine',
  'on-container': 'state.onContainer',
};

function colors(familyKey: keyof typeof COLOR_FAMILIES, label: string): DesignOption[] {
  return COLOR_FAMILIES[familyKey].map((token) => {
    const state = token.slice(familyKey.length + 1);
    return { token, label, state: STATE_OF[state], kind: 'color' };
  });
}

const named = (
  token: string,
  kind: OptionKind,
  extra: Partial<DesignOption> = {}
): DesignOption => ({
  token,
  label: `option.${token}`,
  kind,
  ...extra,
});
const color = (token: string): DesignOption => named(token, 'color');
const px = (token: string, min?: number, max?: number, step?: number): DesignOption =>
  named(token, 'length', { min, max, step });
const num = (token: string, min: number, max: number, step: number): DesignOption =>
  named(token, 'number', { min, max, step });

/** Steps of a scale: `space-300` is "Spacing step 300". */
function scale(
  prefix: string,
  steps: readonly string[],
  kind: OptionKind,
  range: Partial<DesignOption> = {}
): DesignOption[] {
  return steps.map((step) => ({
    token: `${prefix}-${step}`,
    label: `pattern.${prefix}`,
    values: { step },
    kind,
    ...range,
  }));
}

export const DESIGN_SECTIONS: DesignSection[] = [
  {
    id: 'chat',
    label: 'section.chat',
    hint: 'section.chatHint',
    options: [
      color('zobel-bubble-own'),
      color('zobel-bubble-own-text'),
      color('zobel-bubble-other'),
      color('zobel-bubble-other-text'),
      px('zobel-bubble-radius', 0, 32),
      px('zobel-list-avatar', 32, 72),
      color('zobel-tick-sending'),
      color('zobel-tick-sent'),
      color('zobel-tick-read'),
      color('zobel-voice-background'),
      color('zobel-voice-own-background'),
      color('zobel-voice-wave'),
      color('zobel-voice-wave-played'),
      px('zobel-glass-blur', 0, 48),
      num('zobel-glass-tint', 20, 100, 1),
      num('zobel-glass-menu-tint', 20, 100, 1),
      num('zobel-glass-bubble-tint', 20, 100, 1),
      color('tc-link'),
      ...scale('mx-uc', ['1', '2', '3', '4', '5', '6', '7', '8'], 'color'),
    ],
  },
  {
    id: 'backgrounds',
    label: 'section.backgrounds',
    hint: 'section.backgroundsHint',
    options: [
      ...colors('bg', 'family.bg'),
      ...colors('surface', 'family.surface'),
      ...colors('surface-var', 'family.surfaceVar'),
    ],
  },
  {
    id: 'accents',
    label: 'section.accents',
    hint: 'section.accentsHint',
    options: [...colors('primary', 'family.primary'), ...colors('sec', 'family.sec')],
  },
  {
    id: 'status',
    label: 'section.status',
    hint: 'section.statusHint',
    options: [
      ...colors('success', 'family.success'),
      ...colors('warn', 'family.warn'),
      ...colors('crit', 'family.crit'),
    ],
  },
  {
    id: 'media',
    label: 'section.media',
    hint: 'section.mediaHint',
    options: [
      color('overlay'),
      color('media-scrim'),
      color('media-scrim-clear'),
      color('media-scrim-solid'),
      color('media-scrim-hover'),
      color('media-on-scrim'),
      color('call-tile-scrim'),
      color('call-tile-scrim-hover'),
      color('viewer-immersive'),
      color('picker-black'),
      color('picker-white'),
      color('profile-ink-dark'),
      color('profile-ink-light'),
      color('qr-dark'),
      color('qr-light'),
      px('blur-small', 0, 24),
    ],
  },
  {
    id: 'shadows',
    label: 'section.shadows',
    hint: 'section.shadowsHint',
    options: [
      color('shadow-color'),
      ...scale('shadow-e', ['100', '200', '300', '400'], 'text').map((option) => ({
        ...option,
        token: option.token.replace('shadow-e-', 'shadow-e'),
      })),
      named('shadow-inset', 'text'),
      named('shadow-float', 'text'),
      named('shadow-dialog', 'text'),
    ],
  },
  {
    id: 'shapes',
    label: 'section.shapes',
    hint: 'section.shapesHint',
    options: [
      px('radius', 0, 28),
      px('radius-outer', 0, 32),
      px('radius-inner', 0, 28),
      px('radius-padding', 0, 16),
      px('radius-pill', 0, 9999, 1),
      ...scale('radii', ['200', '300', '400', '500'], 'length', { min: 0, max: 32 }),
      px('border-width', 0, 4, 0.5),
      ...scale('border-width', ['300', '400', '500', '600', '700'], 'length', {
        min: 0,
        max: 8,
        step: 0.5,
      }),
      color('focus-ring'),
      px('focus-ring-width', 1, 6, 0.5),
      px('focus-ring-offset', 0, 6, 0.5),
    ],
  },
  {
    id: 'type',
    label: 'section.type',
    hint: 'section.typeHint',
    options: [
      named('font-family', 'font'),
      named('font-family-mono', 'font'),
      ...scale(
        'font-size',
        [
          'x-small',
          'small',
          'label',
          'body',
          'subheading',
          'heading',
          'display',
          'emoji-display',
          'editor',
        ],
        'fontsize',
        { min: 0.5, max: 4, step: 0.0625 }
      ),
      num('font-weight-normal', 100, 900, 100),
      num('font-weight-medium', 100, 900, 100),
      num('font-weight-bold', 100, 900, 100),
      ...scale('font-weight', ['400', '500', '600', '700'], 'number', {
        min: 100,
        max: 900,
        step: 100,
      }),
      num('line-height-body', 1, 2.2, 0.05),
      num('line-height-heading', 1, 2.2, 0.05),
      num('line-height-small', 1, 2.2, 0.05),
      num('code-line-height', 1, 2.2, 0.05),
    ],
  },
  {
    id: 'spacing',
    label: 'section.spacing',
    hint: 'section.spacingHint',
    options: [
      px('page-gutter', 0, 40),
      ...scale(
        'space',
        [
          '050',
          '100',
          '150',
          '200',
          '250',
          '300',
          '400',
          '500',
          '600',
          '700',
          '800',
          '900',
          '1000',
          '1100',
        ],
        'length'
      ),
      ...scale('control-padding', ['150', '200', '300', '400', '500'], 'length'),
    ],
  },
  {
    id: 'sizes',
    label: 'section.sizes',
    hint: 'section.sizesHint',
    options: [
      ...scale('size', ['x50', 'x100', 'x200', 'x300', 'x400', 'x500', 'x600'], 'length'),
      ...scale('icon-size', ['small', 'medium', 'large'], 'length'),
      ...scale(
        'avatar-size',
        ['100', '200', '300', '400', '500', 'small', 'medium', 'large'],
        'length'
      ),
      ...scale(
        'control-height',
        ['touch', '300', '400', '500', 'small', 'medium', 'large'],
        'length'
      ),
      px('target'),
      px('target-hit'),
    ],
  },
  {
    id: 'layout',
    label: 'section.layout',
    hint: 'section.layoutHint',
    options: [
      px('navigation-rail-width'),
      px('sidebar-footer-height'),
      px('header-height'),
      px('page-max-width', 320, 2400, 10),
      px('room-column-min-width', 200, 1200, 10),
      px('side-panel-min-width', 200, 1200, 10),
      px('resize-handle', 2, 24),
    ],
  },
  {
    id: 'opacity',
    label: 'section.opacity',
    hint: 'section.opacityHint',
    options: scale(
      'opacity',
      ['p500', 'p400', 'p300', 'placeholder', 'secondary', 'disabled'],
      'number',
      { min: 0, max: 1, step: 0.05 }
    ),
  },
];

/** Every variable the sections offer, to tell them from ones a person added by hand. */
export const CATALOG_TOKENS = new Set(
  DESIGN_SECTIONS.flatMap((section) => section.options.map((option) => option.token))
);

export const FONT_PRESETS = [
  { label: 'font.system', value: '' },
  { label: 'font.sans', value: 'system-ui, sans-serif' },
  { label: 'font.serif', value: 'Georgia, "Times New Roman", serif' },
  { label: 'font.rounded', value: 'ui-rounded, "SF Pro Rounded", "Nunito", sans-serif' },
  { label: 'font.mono', value: 'ui-monospace, "JetBrains Mono", monospace' },
] as const;

/** Starting points: a kind and three base colours, everything else worked out from them. */
export const PALETTES = [
  { id: 'sable-light', kind: 'light', accent: '#6e56cf', background: '#ffffff', text: '#18181b' },
  { id: 'sable-dark', kind: 'dark', accent: '#bdb6ec', background: '#1b1a21', text: '#eae8f0' },
  { id: 'midnight', kind: 'dark', accent: '#7aa2f7', background: '#0f111a', text: '#e6e9f2' },
  { id: 'amoled', kind: 'dark', accent: '#bb86fc', background: '#000000', text: '#f2f2f2' },
  { id: 'forest', kind: 'dark', accent: '#8fca8a', background: '#152019', text: '#e3efe5' },
  { id: 'ember', kind: 'dark', accent: '#ff8a50', background: '#1d1512', text: '#f6e8e1' },
  { id: 'contrast', kind: 'dark', accent: '#ffd400', background: '#000000', text: '#ffffff' },
  { id: 'ocean', kind: 'light', accent: '#0077b6', background: '#f4fbff', text: '#0b2533' },
  { id: 'sepia', kind: 'light', accent: '#8b5e34', background: '#f4ecd8', text: '#3b2f22' },
  { id: 'rose', kind: 'light', accent: '#d6336c', background: '#fff5f8', text: '#2d1620' },
  { id: 'mint', kind: 'light', accent: '#0f9d76', background: '#f2fbf7', text: '#10261f' },
] as const;
