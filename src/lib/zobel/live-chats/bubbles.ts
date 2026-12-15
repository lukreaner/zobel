import { preferences } from '#lib/settings/preferences.svelte.js';
import { liveQuality } from './quality.svelte.js';

const BODY = ':scope > .content-bubble, :scope > div > .formatted-body';
const active = new Set<HTMLElement>();

function surface(article: Element, incoming = false) {
  if (
    !article.isConnected ||
    article.closest('.thread-covered, .timeline-viewport.initial, [inert]')
  )
    return;
  const host = article.querySelector<HTMLElement>('.message-main');
  if (!host) return;
  const bubble = host.querySelector<HTMLElement>(BODY) ?? host;
  const rect = bubble.getBoundingClientRect();
  const viewport = article.closest('[role="feed"]')?.getBoundingClientRect();
  if (
    !rect.width ||
    !rect.height ||
    rect.bottom <= (viewport?.top ?? 0) ||
    (!incoming && rect.top >= (viewport?.bottom ?? innerHeight))
  )
    return;
  return { host, bubble, rect };
}

function decoration(parent: HTMLElement, css: string) {
  const part = document.createElement('span');
  part.setAttribute('aria-hidden', 'true');
  part.style.cssText = 'position:absolute;pointer-events:none;user-select:none;' + css;
  parent.append(part);
  return part;
}

// Keep decoration out of the measured boxes. In particular never clone the
// contents of a redacted message, even for the duration of a transition.
function play(layer: HTMLElement, frames: Keyframe[], duration: number) {
  active.add(layer);
  layer.dataset.zobelEffect = '';
  const animation = layer.animate(frames, { duration, easing: 'ease-out' });
  const remove = () => {
    layer.remove();
    active.delete(layer);
  };
  animation.onfinish = remove;
  animation.oncancel = remove;
}

export function messageChanged(article: HTMLElement | null, deleted: boolean) {
  if (
    !article ||
    active.size >= 6 ||
    !(deleted ? preferences.deleteDust : preferences.reactionWave)
  )
    return;
  const level = liveQuality();
  if (!level) return;
  const target = surface(article);
  if (!target) return;
  const { host, rect } = target;
  const box = host.getBoundingClientRect();
  const width = Math.min(rect.width, 900);
  const height = Math.min(rect.height, 400);
  const layer = decoration(
    host,
    `left:${rect.left - box.left}px;top:${rect.top - box.top}px;width:${width}px;height:${height}px;overflow:clip;border-radius:var(--radius, 1rem);contain:paint;`
  );
  if (deleted) {
    const shell = decoration(
      layer,
      'inset:0;border-radius:inherit;background:currentColor;opacity:.22;'
    );
    shell.animate([{ transform: 'scale(1)' }, { transform: 'scale(.5,.2)', opacity: 0 }], {
      duration: 210,
      fill: 'forwards',
    });
    const count = level === 3 ? 12 : level === 2 ? 6 : 0;
    for (let i = 0; i < count; i++) {
      const dot = decoration(
        layer,
        `top:50%;left:${((i + 0.5) * 100) / count}%;background:currentColor;border-radius:50%;width:4px;height:4px;`
      );
      dot.animate(
        [
          { transform: 'scale(0)' },
          { opacity: 0.65, offset: 0.25 },
          {
            transform: `translate(${Math.cos(i * 4) * 12}px,${Math.sin(i * 4 + 1) * height * 0.48}px) scale(.25)`,
            opacity: 0,
          },
        ],
        { duration: 340, fill: 'both' }
      );
    }
    play(layer, [{ opacity: 1 }, { opacity: 0 }], count ? 360 : 210);
  } else {
    layer.style.background = 'color-mix(in srgb, currentColor 12%, transparent)';
    if (level > 1) {
      const size = 2 * Math.hypot(width, height);
      const ring = decoration(
        layer,
        `width:${size}px;height:${size}px;bottom:${-size / 2}px;inset-inline-${article.classList.contains('align-own') ? 'end' : 'start'}:${-size / 2}px;background:radial-gradient(closest-side, transparent 53%,currentColor 78%,transparent);`
      );
      ring.animate(
        [
          { transform: 'scale(.02)', opacity: 0.45 },
          { transform: 'scale(1.3)', opacity: 0 },
        ],
        { duration: level === 3 ? 410 : 320, fill: 'both' }
      );
    }
    play(layer, [{ opacity: 1 }, { opacity: 0 }], level === 3 ? 410 : level === 2 ? 320 : 170);
  }
}

/** Only adjacent, grouped bubbles at the live end are candidates. */
export function joinBubbles(previous: Element, newest: HTMLElement): boolean {
  if (
    !preferences.bubbleJoin ||
    !newest.classList.contains('collapsed') ||
    previous !== newest.previousElementSibling ||
    active.size >= 6
  )
    return false;
  const level = liveQuality();
  if (level < 2) return false;
  const message = newest.querySelector('.message.layout-bubble');
  const prior = previous.querySelector('.message.layout-bubble');
  if (!message || !prior) return false;
  const from = surface(prior);
  const to = surface(message, true);
  if (!from || !to || from.bubble === from.host || to.bubble === to.host) return false;
  const gap = to.rect.top - from.rect.bottom;
  const left = Math.max(from.rect.left, to.rect.left);
  const right = Math.min(from.rect.right, to.rect.right);
  const width = Math.min(right - left - 12, 72);
  if (gap < 0 || gap > 20 || width < 18) return false;
  const box = to.host.getBoundingClientRect();
  const bg = getComputedStyle(to.bubble).backgroundColor;
  const bridge = decoration(
    to.host,
    `background:${bg};left:${(left + right - width) / 2 - box.left}px;top:${from.rect.bottom - box.top - 2}px;width:${width}px;height:${gap + 4}px;clip-path:polygon(0 0,100% 0,80% 30%,75% 50%,80% 70%,100% 100%,0 100%,20% 70%,25% 50%,20% 30%);`
  );
  play(
    bridge,
    [
      { transform: 'scaleX(.65)' },
      { transform: 'scaleX(1)', offset: 0.4 },
      { transform: 'scaleX(0)', opacity: 0 },
    ],
    level === 3 ? 390 : 300
  );
  return true;
}
