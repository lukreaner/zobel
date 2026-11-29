/**
 * Keeps `:hover` styles off touch screens. A browser on a touch screen treats the last tapped
 * element as hovered until something else is tapped, so a button stays lit after a tap. Sable
 * guards some of its hover rules against that by hand; this PostCSS plugin does it for all of
 * them, also those Sable adds later, by moving each hover selector into
 * `@media (hover: hover)`.
 *
 * Left alone are rules that reveal something (opacity, visibility, display, filter …), because on
 * a touch screen a tap is the only way to get at what they reveal, and rules already inside a
 * media query about hovering.
 */

const REVEALS = new Set([
  'opacity',
  'visibility',
  'display',
  'filter',
  'pointer-events',
  'content',
  'clip-path',
  'height',
  'max-height',
  'width',
  'max-width',
]);

const HOVER = /:hover\b/;
/** `:is(:hover, :focus-visible)` and the like, where hovering is one way among others. */
const HOVER_AMONG_OTHERS = /:(is|where)\(([^()]*)\)/g;

function insideHoverMedia(rule) {
  for (let parent = rule.parent; parent; parent = parent.parent) {
    if (parent.type === 'atrule' && parent.name === 'media' && /hover/.test(parent.params))
      return true;
  }
  return false;
}

/** The selector as it applies without a mouse, or null when it only ever applies to hovering. */
export function withoutHover(selector) {
  const stripped = selector.replace(HOVER_AMONG_OTHERS, (whole, name, list) => {
    const options = list.split(',').map((option) => option.trim());
    if (!options.includes(':hover')) return whole;
    const others = options.filter((option) => option !== ':hover');
    return others.length > 0 ? `:${name}(${others.join(', ')})` : whole;
  });
  return HOVER.test(stripped) ? null : stripped;
}

export default function hoverNeedsAMouse() {
  return {
    postcssPlugin: 'zobel-hover-needs-a-mouse',
    Rule(rule, { AtRule }) {
      if (!HOVER.test(rule.selector) || insideHoverMedia(rule)) return;
      if (rule.parent?.type === 'atrule' && rule.parent.name.endsWith('keyframes')) return;
      const reveals = rule.nodes.some((node) => node.type === 'decl' && REVEALS.has(node.prop));
      if (reveals) return;

      const hovering = [];
      const always = [];
      for (const selector of rule.selectors) {
        if (!HOVER.test(selector)) {
          always.push(selector);
          continue;
        }
        hovering.push(selector);
        const rest = withoutHover(selector);
        if (rest !== null) always.push(rest);
      }

      const media = new AtRule({ name: 'media', params: '(hover: hover)' });
      media.append(rule.clone({ selectors: hovering }));
      rule.after(media);
      if (always.length > 0) rule.selectors = always;
      else rule.remove();
    },
  };
}

hoverNeedsAMouse.postcss = true;
