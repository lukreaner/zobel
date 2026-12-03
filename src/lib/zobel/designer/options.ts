/**
 * Everything the design editor can set, by section. The colour families are Sable's palette
 * (`COLOR_FAMILIES`); the rest are single variables of Sable's or Zobel's. Labels are keys under
 * `zobel.designer` in Zobel's locales.
 */
import { COLOR_FAMILIES } from './design.js';

export type OptionKind = 'color' | 'length' | 'number' | 'font';

export interface DesignOption {
  /** The variable, without the dashes. */
  token: string;
  /** Translation key of its name, or of its family and its state. */
  label: string;
  /** Translation key of the state within a family, shown after its name. */
  state?: string;
  kind: OptionKind;
  min?: number;
  max?: number;
  step?: number;
  unit?: 'px' | 'rem' | '';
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

const color = (token: string): DesignOption => ({ token, label: `option.${token}`, kind: 'color' });
const px = (token: string, min: number, max: number, step = 1): DesignOption => ({
  token,
  label: `option.${token}`,
  kind: 'length',
  unit: 'px',
  min,
  max,
  step,
});
const num = (token: string, min: number, max: number, step: number): DesignOption => ({
  token,
  label: `option.${token}`,
  kind: 'number',
  unit: '',
  min,
  max,
  step,
});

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
    id: 'shapes',
    label: 'section.shapes',
    hint: 'section.shapesHint',
    options: [
      px('radius', 0, 28),
      px('radius-outer', 0, 32),
      px('border-width', 0, 4, 0.5),
      color('focus-ring'),
      px('focus-ring-width', 1, 6),
    ],
  },
  {
    id: 'type',
    label: 'section.type',
    hint: 'section.typeHint',
    options: [
      { token: 'font-family', label: 'option.font-family', kind: 'font' },
      num('font-weight-normal', 100, 900, 100),
      num('font-weight-medium', 100, 900, 100),
      num('font-weight-bold', 100, 900, 100),
      num('line-height-body', 1, 2, 0.05),
      num('line-height-heading', 1, 2, 0.05),
    ],
  },
  {
    id: 'sizes',
    label: 'section.sizes',
    hint: 'section.sizesHint',
    options: [
      px('page-gutter', 4, 32),
      px('avatar-size-small', 16, 48),
      px('avatar-size-medium', 24, 64),
      px('avatar-size-large', 32, 96),
      px('icon-size-medium', 12, 32),
    ],
  },
  {
    id: 'effects',
    label: 'section.effects',
    hint: 'section.effectsHint',
    options: [color('shadow-color'), color('overlay'), color('media-scrim')],
  },
];

export const FONT_PRESETS = [
  { label: 'font.system', value: '' },
  { label: 'font.sans', value: 'system-ui, sans-serif' },
  { label: 'font.serif', value: 'Georgia, "Times New Roman", serif' },
  { label: 'font.rounded', value: 'ui-rounded, "SF Pro Rounded", "Nunito", sans-serif' },
  { label: 'font.mono', value: 'ui-monospace, "JetBrains Mono", monospace' },
] as const;
