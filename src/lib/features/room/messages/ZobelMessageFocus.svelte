<!--
  Zobel: what a long press on a message opens on a phone. Sable shows a sheet from the bottom
  edge, which has nothing to do with the message that was pressed. Here the message stays lit
  while the rest of the chat dims, moves up if it has to make room, and its reactions and menu
  grow out of it: above and below, on the side the message is on.

  The message itself is not copied. The dimming is one element with a hole where the message is,
  and the message is moved by what is inside its row (`.message-content`), which is all that may
  be moved there: the timeline measures the row.
-->
<script lang="ts">
  import { Dialog } from 'bits-ui';
  import IconContext from 'phosphor-svelte/lib/IconContext';
  import { onDestroy, tick, untrack } from 'svelte';

  import { i18n } from '#lib/i18n.js';
  import { holdOverlayBack } from '#lib/platform/overlay-back.svelte.js';
  import { suppressBanners } from '#lib/ui/banner-suppression.svelte.js';
  import { overlayLayer } from '#lib/ui/overlay-layer.js';
  import '#lib/ui/primitives/menu.css';
  import { scrollHint } from '#lib/ui/scroll-hint.js';

  import { placeFocus, type FocusPlace } from '#lib/zobel/motion/message-focus.js';
  import { recentPressPoint } from '#lib/zobel/motion/press-point.js';
  import { springCurve, SPRINGS } from '#lib/zobel/motion/spring.js';

  import MessageQuickReactions from './MessageQuickReactions.svelte';
  import { messageMenuRows, type MessageActions } from './message-menu-items';

  type Props = MessageActions & {
    open?: boolean;
    source: HTMLElement;
  };

  let { open = $bindable(false), source, roomId, linkDestination, ...actions }: Props = $props();
  let rows = $derived(messageMenuRows(actions));

  const LEAVE_MS = 180;
  const MOVE = springCurve(SPRINGS.surface);

  let leaving = $state(false);
  let place = $state.raw<FocusPlace | null>(null);
  /** The corners of the hole: the bubble's own, where the message is one bubble. */
  let corners = $state<string | null>(null);
  /** Whether the message has a ring round its bubble (it mentions you), which stays lit. */
  let ringed = $state(false);
  let menu = $state<HTMLElement | null>(null);
  let strip = $state<HTMLElement | null>(null);
  let lift: Animation | undefined;
  let lifted = 0;
  let frame = 0;
  let leaveTimer: ReturnType<typeof setTimeout> | undefined;

  /** Where the finger pressed when the menu opened; the reactions go by it. */
  const press = recentPressPoint();

  /** The press, if it was on the message; a menu opened otherwise has no finger to follow. */
  function pressedOn(box: DOMRect): { x: number; y: number } | null {
    if (!press) return null;
    const on =
      press.x >= box.left - 8 &&
      press.x <= box.right + 8 &&
      press.y >= box.top - 8 &&
      press.y <= box.bottom + 8;
    return on ? { x: press.x, y: press.y } : null;
  }

  /** The message on the page. The timeline may build its row anew while the menu is open. */
  let message = untrack(() => source);
  const row = untrack(
    () => source.closest<HTMLElement>('[data-timeline-key]')?.dataset.timelineKey
  );

  /** Whether the message is still on the page, looking for its row again if it was rebuilt. */
  function stillThere(): boolean {
    if (message.isConnected) return true;
    const rebuilt = row
      ? document.querySelector<HTMLElement>(
          `[data-timeline-key="${CSS.escape(row)}"] article.message`
        )
      : null;
    if (!rebuilt) return false;
    // What the old row was moved by is gone with it; the new one starts in its place.
    lift = undefined;
    lifted = 0;
    place = null;
    message = rebuilt;
    return true;
  }

  const content = (): HTMLElement =>
    message.querySelector<HTMLElement>(':scope > .message-content') ?? message;

  /** Smaller than this, a part of a message is an ornament: who has read it, not a bubble. */
  const LEAST = { width: 40, height: 24 };

  /**
   * The pieces of the message that show: its bubble, a picture, the card of what it answers.
   * A part without a background of its own is only there to lay out what is in it, and is
   * taken apart once.
   */
  function messageRect(): DOMRect {
    const pieces: Element[] = [];
    for (const part of message.querySelectorAll(':scope .message-main > *')) {
      const plain =
        part.childElementCount > 0 &&
        !part.matches('img, video, canvas') &&
        getComputedStyle(part).backgroundColor === 'rgba(0, 0, 0, 0)';
      pieces.push(...(plain ? part.children : [part]));
    }
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const piece of pieces) {
      const rect = piece.getBoundingClientRect();
      if (rect.width < LEAST.width || rect.height < LEAST.height) continue;
      left = Math.min(left, rect.left);
      top = Math.min(top, rect.top);
      right = Math.max(right, rect.right);
      bottom = Math.max(bottom, rect.bottom);
    }
    if (left === Infinity) return message.getBoundingClientRect();
    return new DOMRect(left, top, right - left, bottom - top);
  }

  /** The message whose layer is held, and what its `will-change` was before. */
  let held: { element: HTMLElement; before: string } | null = null;

  /**
   * Holds the moved message on a layer of its own until the menu is gone. When the move ended, a
   * phone took it off its layer, and for two frames drew the chat under it over the menu.
   */
  function holdLayer(element: HTMLElement): void {
    if (held?.element === element) return;
    releaseLayer();
    held = { element, before: element.style.willChange };
    element.style.willChange = 'translate';
  }

  function releaseLayer(): void {
    if (!held) return;
    held.element.style.willChange = held.before;
    held = null;
  }

  function moveTo(offset: number): void {
    if (Math.abs(offset - lifted) < 0.5) return;
    holdLayer(content());
    const from = lifted;
    lifted = offset;
    const previous = lift;
    lift = content().animate(
      { translate: [`0 ${from.toFixed(1)}px`, `0 ${offset.toFixed(1)}px`] },
      { duration: MOVE.durationMs, easing: MOVE.easing, fill: 'both', composite: 'add' }
    );
    previous?.cancel();
  }

  function measure(): void {
    if (!stillThere()) {
      finish();
      return;
    }
    const rect = messageRect();
    // Where the message is without the move it has been given.
    const rest = new DOMRect(rect.x, rect.y - currentLift(), rect.width, rect.height);
    const styles = getComputedStyle(document.documentElement);
    const next = placeFocus({
      message: rest,
      // `align-own` says that own messages go to the far side, `own` that this is one.
      own: message.classList.contains('own') && message.classList.contains('align-own'),
      rtl: styles.direction === 'rtl',
      viewport: { width: window.innerWidth, height: window.innerHeight },
      safeTop: insetOf('top'),
      safeBottom: insetOf('bottom'),
      menu: { width: menu?.offsetWidth ?? 0, height: menuHeight() },
      strip: { width: strip?.offsetWidth ?? 0, height: strip?.offsetHeight ?? 0 },
      press: pressedOn(rest),
    });
    if (
      place &&
      Math.abs(next.hole.top - place.hole.top) < 0.5 &&
      Math.abs(next.hole.left - place.hole.left) < 0.5 &&
      Math.abs(next.menu.top - place.menu.top) < 0.5 &&
      Math.abs(next.menu.left - place.menu.left) < 0.5 &&
      Math.abs(next.strip.left - place.strip.left) < 0.5 &&
      Math.abs(next.hole.height - place.hole.height) < 0.5
    )
      return;
    place = next;
    moveTo(next.shift);
    shapeHole(rect);
  }

  /** What `messenger-look.css` rings: a message that mentions you, but not in a chat for two. */
  const RINGED =
    'html:not([data-zobel-chat="one-to-one"]) .message:is(.mention-loud, .mention-silent)';

  /**
   * The hole takes the corners of the bubble, so that one cornered for a speech bubble tail is not
   * cut round; and it reaches past the bubble only for the ring a mention has. Reaching past it
   * always, it showed whatever lay round the message, undimmed: a light rim.
   */
  function shapeHole(rect: DOMRect): void {
    ringed = message.matches(RINGED);
    const bubble = message.querySelector<HTMLElement>(
      '.message-main :is(.content-bubble, .formatted-body:not(.content-bubble *))'
    );
    const box = bubble?.getBoundingClientRect();
    const alone =
      bubble &&
      box &&
      Math.abs(box.left - rect.left) < 1 &&
      Math.abs(box.top - rect.top) < 1 &&
      Math.abs(box.right - rect.right) < 1 &&
      Math.abs(box.bottom - rect.bottom) < 1;
    if (!alone) {
      corners = null;
      return;
    }
    const styles = getComputedStyle(bubble);
    const radii = [
      styles.borderTopLeftRadius,
      styles.borderTopRightRadius,
      styles.borderBottomRightRadius,
      styles.borderBottomLeftRadius,
    ];
    corners = radii.every((radius) => radius.endsWith('px'))
      ? radii.map((radius) => `calc(${radius} + var(--zobel-focus-ring))`).join(' ')
      : null;
  }

  /** The menu with all its rows: what is in it, since the menu itself is held to the room it gets. */
  function menuHeight(): number {
    if (!menu) return 0;
    const rows = menu.querySelector('.menu-scroll-content');
    return (rows?.scrollHeight ?? menu.scrollHeight) + menu.offsetHeight - menu.clientHeight;
  }

  function currentLift(): number {
    const [, y] = getComputedStyle(content()).translate.split(' ');
    return y ? Number.parseFloat(y) || 0 : 0;
  }

  let probe: HTMLElement | null = null;
  /** The safe area as pixels, which a script only gets by measuring something that uses it. */
  function insetOf(edge: 'top' | 'bottom'): number {
    if (!probe) {
      probe = document.createElement('div');
      probe.style.cssText =
        'position:fixed;visibility:hidden;pointer-events:none;inset:0 auto auto 0;width:0;' +
        'padding-top:var(--safe-top);padding-bottom:var(--safe-bottom)';
      document.body.append(probe);
    }
    const styles = getComputedStyle(probe);
    return Number.parseFloat(edge === 'top' ? styles.paddingTop : styles.paddingBottom) || 0;
  }

  function watch(): void {
    measure();
    if (!leaving) frame = requestAnimationFrame(watch);
  }

  $effect(() => {
    if (!open) return;
    const release = suppressBanners();
    void tick().then(() => {
      watch();
    });
    return () => {
      cancelAnimationFrame(frame);
      release();
    };
  });

  function finish(): void {
    clearTimeout(leaveTimer);
    cancelAnimationFrame(frame);
    lift?.cancel();
    lift = undefined;
    lifted = 0;
    releaseLayer();
    probe?.remove();
    probe = null;
    open = false;
  }

  /** Lets everything go back to where it came from, and then is gone. */
  function leave(): void {
    if (leaving) return;
    leaving = true;
    cancelAnimationFrame(frame);
    if (lifted !== 0) {
      const back = content().animate(
        { translate: [`0 ${lifted.toFixed(1)}px`, '0 0'] },
        {
          duration: LEAVE_MS,
          easing: 'cubic-bezier(0.3, 0, 0.2, 1)',
          fill: 'both',
          composite: 'add',
        }
      );
      lift?.cancel();
      lift = back;
      lifted = 0;
    }
    leaveTimer = setTimeout(finish, LEAVE_MS);
  }

  function run(action: () => void): void {
    leave();
    action();
  }

  holdOverlayBack(() => open && !leaving, leave);

  onDestroy(() => {
    clearTimeout(leaveTimer);
    cancelAnimationFrame(frame);
    lift?.cancel();
    releaseLayer();
    probe?.remove();
  });
</script>

<Dialog.Root
  bind:open={
    () => open,
    (next) => {
      if (!next) leave();
    }
  }
>
  <Dialog.Portal>
    <Dialog.Content
      class={['zobel-focus', { leaving, placed: place !== null, right: place?.right }]}
      {...overlayLayer()}
      aria-label={i18n.t('timeline.moreActions')}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
      }}
    >
      <div
        class={['zobel-focus-hole', { ringed }]}
        style:border-radius={corners}
        style:left="{place?.hole.left ?? 0}px"
        style:top="{place?.hole.top ?? 0}px"
        style:width="{place?.hole.width ?? 0}px"
        style:height="{place?.hole.height ?? 0}px"
        style:translate="0 {place?.shift ?? 0}px"
      ></div>
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class="zobel-focus-away" onclick={leave}></div>
      <IconContext values={{ 'aria-hidden': 'true' }}>
        {#if actions.onReact}
          {@const react = actions.onReact}
          <div
            bind:this={strip}
            class="zobel-focus-strip"
            style:left="{place?.strip.left ?? 0}px"
            style:top="{place?.strip.top ?? 0}px"
          >
            <MessageQuickReactions
              count={6}
              onReact={(emoji) => {
                run(() => {
                  react(emoji);
                });
              }}
              onAdd={actions.onAddReaction
                ? () => {
                    run(() => actions.onAddReaction?.());
                  }
                : undefined}
              divider={false}
              {roomId}
              roomy
            />
          </div>
        {/if}
        <div
          bind:this={menu}
          class="menu-surface menu-floats zobel-focus-menu"
          role="menu"
          style:left="{place?.menu.left ?? 0}px"
          style:top="{place?.menu.top ?? 0}px"
          style:max-height="{place?.menu.maxHeight ?? 0}px"
        >
          <div class="menu-scroll-content" {@attach scrollHint}>
            {#if linkDestination}
              <p class="zobel-focus-link">
                {i18n.t('timeline.linkDestination')}: <bdi dir="ltr">{linkDestination}</bdi>
              </p>
            {/if}
            {#each rows as row (row.key)}
              {@const RowIcon = row.icon}
              {#if row.separated}<div class="menu-separator"></div>{/if}
              <button
                type="button"
                role="menuitem"
                class={[
                  'menu-item menu-item-trailing-icon',
                  row.destructive && 'menu-item-destructive',
                ]}
                onclick={() => {
                  run(row.run);
                }}
              >
                <RowIcon class={row.mirrored ? 'mirror-rtl' : undefined} />
                <span>{i18n.t(row.label)}</span>
              </button>
            {/each}
          </div>
        </div>
      </IconContext>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

<style>
  :global(.zobel-focus) {
    inset: 0;
    outline: none;
    position: fixed;
  }

  .zobel-focus-away {
    inset: 0;
    position: absolute;
  }

  /*
   * Nothing but its shadow, which is the whole screen but the message. For a message that
   * mentions you it reaches a little past the bubble, so the ring round it (messenger-look.css)
   * stays lit.
   */
  .zobel-focus-hole {
    --zobel-focus-ring: 0px;

    border-radius: calc(var(--zobel-bubble-radius, var(--radius)) + var(--zobel-focus-ring));
    box-shadow: 0 0 0 200vmax color-mix(in srgb, var(--media-scrim-solid) 45%, transparent);
    box-sizing: content-box;
    margin: calc(-1 * var(--zobel-focus-ring));
    opacity: 0;
    padding: var(--zobel-focus-ring);
    pointer-events: none;
    position: absolute;
    transition:
      opacity 200ms ease-out,
      translate var(--zobel-spring-surface-ms) var(--zobel-spring-surface);

    /*
     * A layer of its own for as long as it is there. The shadow reaches far past the screen, and
     * a phone that took it off its layer when the move had ended drew one frame without it: the
     * whole chat flashed undimmed. Whatever else moves when the menu opens is held on its layer
     * as well (the menu, the reactions, the message itself): each one let go when its move ended
     * was a frame drawn wrong on that phone.
     */
    will-change: opacity, translate;
  }

  .zobel-focus-hole.ringed {
    --zobel-focus-ring: 2px;
  }

  :global(.zobel-focus.placed) .zobel-focus-hole {
    opacity: 1;
  }

  .zobel-focus-strip,
  .zobel-focus-menu {
    opacity: 0;
    position: absolute;
    scale: 0.6;
    /* Layers of their own while open, as the hole's: see there. */
    will-change: opacity, scale;
  }

  .zobel-focus-strip :global(.quick-reaction) {
    will-change: opacity, scale;
  }

  .zobel-focus-strip {
    background: var(--surface-container);
    border: var(--border-width) solid var(--surface-container-line);
    border-radius: var(--radius-pill);
    box-shadow: var(--shadow-dialog);
    color: var(--surface-on-container);
    max-width: calc(100vw - 1.5rem);
    overflow: hidden;
    padding: var(--space-050) var(--space-150);
    transform-origin: bottom left;
  }

  .zobel-focus-menu {
    transform-origin: top left;
  }

  :global(.zobel-focus.right) .zobel-focus-strip {
    transform-origin: bottom right;
  }

  :global(.zobel-focus.right) .zobel-focus-menu {
    transform-origin: top right;
  }

  :global(.zobel-focus.placed) :is(.zobel-focus-strip, .zobel-focus-menu) {
    opacity: 1;
    scale: 1;
    transition:
      scale var(--zobel-spring-control-ms) var(--zobel-spring-control),
      opacity 140ms ease-out;
  }

  /* The reactions come one after the other, each with a little bounce. */
  :global(.zobel-focus.placed) .zobel-focus-strip :global(.quick-reaction) {
    animation: zobel-focus-pop var(--zobel-spring-pop-ms) var(--zobel-spring-pop) backwards;
  }

  .zobel-focus-strip :global(.quick-reaction:nth-child(2)) {
    animation-delay: 30ms;
  }

  .zobel-focus-strip :global(.quick-reaction:nth-child(3)) {
    animation-delay: 60ms;
  }

  .zobel-focus-strip :global(.quick-reaction:nth-child(4)) {
    animation-delay: 90ms;
  }

  .zobel-focus-strip :global(.quick-reaction:nth-child(5)) {
    animation-delay: 120ms;
  }

  .zobel-focus-strip :global(.quick-reaction:nth-child(n + 6)) {
    animation-delay: 150ms;
  }

  @keyframes zobel-focus-pop {
    from {
      opacity: 0;
      scale: 0.3;
    }
  }

  :global(.zobel-focus.leaving) :is(.zobel-focus-hole, .zobel-focus-strip, .zobel-focus-menu) {
    opacity: 0;
  }

  @media (prefers-reduced-motion: no-preference) {
    :global(.zobel-focus.leaving) :is(.zobel-focus-hole, .zobel-focus-strip, .zobel-focus-menu) {
      transition:
        opacity 160ms ease-in,
        scale 180ms cubic-bezier(0.4, 0, 1, 1);
    }

    :global(.zobel-focus.leaving) :is(.zobel-focus-strip, .zobel-focus-menu) {
      scale: 0.82;
    }
  }

  .zobel-focus-link {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    margin: 0;
    overflow-wrap: anywhere;
    padding: var(--space-200) var(--space-300);
  }

  @media (prefers-reduced-motion: reduce) {
    .zobel-focus-hole,
    .zobel-focus-strip,
    .zobel-focus-menu {
      transition: none;
    }
  }
</style>
