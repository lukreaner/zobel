<!--
  Tabs whose pages are a scroll that snaps (Appearance → "Native animations"), in place of
  Sable's `Tabs.svelte`, which moves its pages by script under the finger. The browser follows a
  swipe between pages itself; the mark under the tabs follows the scroll through a scroll timeline;
  a tab tapped glides there in the compositor on Zobel's spring. A page is only built while it is
  shown or a swipe may reach it, as Sable's tabs do. Without native animations, Sable's tabs.
-->
<script lang="ts">
  import { Tabs } from 'bits-ui';
  import { tick, untrack, type Snippet } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { on } from 'svelte/events';
  import { SvelteSet } from 'svelte/reactivity';

  import { inlineSign } from '#lib/language.svelte.js';
  import SableTabs from '#lib/ui/Tabs.svelte';
  import { scrollHintX } from '#lib/ui/scroll-hint.js';

  import { scrollSheetsActive } from './scroll-sheet.svelte.js';
  import { SPRINGS, springPlan } from './spring.js';

  interface Tab {
    label: string;
    value: string;
    body: Snippet;
  }

  interface Props {
    tabs: (Tab | null)[];
    value: string;
  }

  let { tabs: providedTabs, value = $bindable() }: Props = $props();
  const tabs = $derived(providedTabs.filter((tab) => tab !== null));
  const activeIndex = $derived(tabs.findIndex((tab) => tab.value === value));
  // Chosen once, so that the tabs do not change their make while they are shown.
  const native = scrollSheetsActive();

  /** The pages built besides the one shown: those a swipe under way may reach. */
  const built = new SvelteSet<number>();
  const tabElements = $state<HTMLButtonElement[]>([]);
  let scroller: HTMLElement | null = null;
  let highlight = $state<HTMLElement | null>(null);
  let glide: Animation[] | undefined;
  let request = 0;

  const NEAR = 2;

  function pageWidth(): number {
    return Math.max(scroller?.clientWidth ?? 0, 1);
  }

  function placeOf(index: number): number {
    return inlineSign() * index * pageWidth();
  }

  /** The page the scroll shows, as near as it is. */
  function shownIndex(): number {
    if (!scroller) return activeIndex;
    return Math.round(Math.abs(scroller.scrollLeft) / pageWidth());
  }

  function finishGlide(): void {
    request += 1;
    const running = glide;
    if (running === undefined) return;
    glide = undefined;
    for (const animation of running) animation.cancel();
    scroller?.style.removeProperty('scroll-snap-type');
  }

  /** Puts the page of the tab chosen in view at once. */
  function align(): void {
    if (!scroller || activeIndex < 0) return;
    finishGlide();
    scroller.scrollLeft = placeOf(activeIndex);
  }

  /** Where the mark under a tab is, and how wide, in the strip. */
  function bounds(index: number): { left: number; width: number } | null {
    const tab = tabElements[index] as HTMLButtonElement | undefined;
    if (!tab) return null;
    return {
      left: tab.offsetLeft - (tab.parentElement?.scrollLeft ?? 0),
      width: tab.offsetWidth,
    };
  }

  /**
   * The mark follows the scroll of the pages: a keyframe for each page, read from the scroll in
   * the compositor where the browser can, without the page's script.
   */
  let follow: Animation | undefined;
  function followScroll(): void {
    follow?.cancel();
    follow = undefined;
    if (!highlight || !scroller || tabs.length === 0) return;
    const marks = tabs.map((_, index) => bounds(index));
    if (marks.some((mark) => mark === null)) return;
    const frames = (marks as { left: number; width: number }[]).map((mark, index) => ({
      offset: tabs.length > 1 ? index / (tabs.length - 1) : 0,
      translate: `${String(mark.left)}px calc(50% + 0.5px)`,
      width: `${String(mark.width)}px`,
    }));
    if (tabs.length === 1) frames.push({ ...frames[0], offset: 1 });
    if (typeof ScrollTimeline === 'undefined') return;
    follow = highlight.animate(frames, {
      timeline: new ScrollTimeline({ source: scroller, axis: 'inline' }),
      fill: 'both',
    });
  }

  /** A tab was tapped: its page glides in, in the compositor, and the mark with it. */
  async function goTo(index: number): Promise<void> {
    if (!scroller) return;
    finishGlide();
    const current = request;
    const from = scroller.scrollLeft;
    const fromMark = bounds(shownIndex());
    built.add(index);
    await tick();
    if (request !== current || !scroller) return;
    const target = placeOf(index);
    const distance = target - from;
    const still = document.documentElement.dataset.reducedMotion === 'on';
    if (Math.abs(distance) < NEAR || still) {
      scroller.scrollLeft = target;
      rest();
      return;
    }
    scroller.style.scrollSnapType = 'none';
    scroller.scrollLeft = target;
    const plan = springPlan(SPRINGS.surface, Math.abs(distance), 0);
    const timing: KeyframeAnimationOptions = { duration: plan.durationMs, easing: plan.easing };
    const pages = [...scroller.querySelectorAll<HTMLElement>(':scope > .zobel-tab-page')];
    const animations = pages.map((page) =>
      page.animate([{ translate: `${String(distance)}px 0px` }, { translate: '0px 0px' }], timing)
    );
    const toMark = bounds(index);
    if (highlight && fromMark && toMark) {
      animations.push(
        highlight.animate(
          [
            {
              translate: `${String(fromMark.left)}px calc(50% + 0.5px)`,
              width: `${String(fromMark.width)}px`,
            },
            {
              translate: `${String(toMark.left)}px calc(50% + 0.5px)`,
              width: `${String(toMark.width)}px`,
            },
          ],
          timing
        )
      );
    }
    glide = animations;
    void animations[0].finished.then(
      () => {
        if (glide !== animations) return;
        glide = undefined;
        scroller?.style.removeProperty('scroll-snap-type');
        rest();
      },
      () => undefined
    );
  }

  /** The scroll is at rest on a page: that tab is chosen, and the other pages go. */
  function rest(): void {
    if (glide !== undefined || !scroller) return;
    const index = shownIndex();
    if (Math.abs(Math.abs(scroller.scrollLeft) - index * pageWidth()) >= NEAR) return;
    const tab = tabs.at(index);
    if (tab && tab.value !== value) value = tab.value;
    built.clear();
    tabElements[index]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }

  // Not read as it is set: the attachment would run anew for its own change.
  const pager: Attachment<HTMLElement> = (element) => untrack(() => setUpPager(element));

  function setUpPager(element: HTMLElement): () => void {
    scroller = element;
    let touching = false;
    // A ResizeObserver reports once as it starts, for a size that did not change.
    let measured = false;
    const watch = new ResizeObserver(() => {
      if (measured) align();
      measured = true;
      followScroll();
    });
    watch.observe(element);
    const lift = (event: TouchEvent): void => {
      if (event.touches.length > 0) return;
      touching = false;
      // A touch can stop the glide after its scrollend has already fired.
      if (built.size > 0) rest();
    };
    const offs = [
      on(
        element,
        'touchstart',
        () => {
          touching = true;
          finishGlide();
        },
        { passive: true }
      ),
      on(element, 'touchend', lift, { passive: true }),
      on(element, 'touchcancel', lift, { passive: true }),
      // The pages a swipe may reach are built as it starts, as Sable's tabs build them.
      on(
        element,
        'scroll',
        () => {
          // Native scrolling can cancel the touch before the first scroll event.
          // Keep the two pages being drawn mounted through the glide after lift.
          if (glide !== undefined) return;
          const position = Math.abs(element.scrollLeft) / pageWidth();
          if (position === activeIndex) return;
          built.add(Math.floor(position));
          built.add(Math.ceil(position));
        },
        { passive: true }
      ),
      on(element, 'scrollend', () => {
        if (!touching) rest();
      }),
    ];
    align();
    return () => {
      watch.disconnect();
      built.clear();
      for (const off of offs) off();
      follow?.cancel();
      finishGlide();
      scroller = null;
    };
  }

  // Chosen from elsewhere (a link, the app): the page is there at once.
  $effect(() => {
    const index = activeIndex;
    if (!scroller || glide !== undefined) return;
    if (Math.abs(scroller.scrollLeft - placeOf(index)) >= NEAR && shownIndex() !== index) align();
  });

  const watchStrip: Attachment<HTMLElement> = (strip) => {
    const observer = new ResizeObserver(followScroll);
    observer.observe(strip);
    for (const tab of tabElements) observer.observe(tab);
    return () => {
      observer.disconnect();
    };
  };
</script>

{#if !native}
  <SableTabs tabs={providedTabs} bind:value />
{:else}
  <Tabs.Root
    activationMode="manual"
    {value}
    onValueChange={(next) => {
      const index = tabs.findIndex((tab) => tab.value === next);
      if (index >= 0) void goTo(index);
    }}
  >
    {#snippet child({ props })}
      <div {...props} class="tabs-viewport">
        <Tabs.List>
          {#snippet child({ props })}
            <div {...props} class="tab-strip" {@attach watchStrip}>
              <span bind:this={highlight} class="tab-highlight" aria-hidden="true"></span>
              <div class="tab-scroll" onscroll={followScroll} {@attach scrollHintX}>
                {#each tabs as tab, index (tab.value)}
                  <Tabs.Trigger value={tab.value}>
                    {#snippet child({ props })}
                      <button
                        {...props}
                        type="button"
                        class="btn tab"
                        bind:this={tabElements[index]}
                      >
                        {tab.label}
                      </button>
                    {/snippet}
                  </Tabs.Trigger>
                {/each}
              </div>
            </div>
          {/snippet}
        </Tabs.List>
        <div class="zobel-tabs-scroll" {@attach pager}>
          {#each tabs as tab, index (tab.value)}
            <Tabs.Content value={tab.value}>
              {#snippet child({ props })}
                <div {...props} hidden={false} class="zobel-tab-page" data-index={index}>
                  {#if index === activeIndex || built.has(index)}
                    {@render tab.body()}
                  {/if}
                </div>
              {/snippet}
            </Tabs.Content>
          {/each}
        </div>
      </div>
    {/snippet}
  </Tabs.Root>
{/if}

<style>
  .tabs-viewport {
    display: flex;
    flex-direction: column;
    height: 100%;
    width: 100%;
  }

  .zobel-tabs-scroll {
    display: flex;
    flex: 1;
    min-height: 0;
    overflow: auto hidden;
    overscroll-behavior-x: contain;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
    touch-action: pan-x pan-y;
  }

  .zobel-tabs-scroll::-webkit-scrollbar {
    display: none;
  }

  .zobel-tab-page {
    container-type: size;
    flex: 0 0 100%;
    height: 100%;
    overflow: hidden auto;

    /* Up and down stays in the page; across goes on to the pages. */
    overscroll-behavior-y: contain;
    scroll-snap-align: start;
    scroll-snap-stop: always;
  }

  .tab-strip {
    --tab-highlight-thickness: 5;

    border-bottom: var(--border-width) solid var(--bg-container-line);
    overflow: visible;
    position: relative;
  }

  .tab-scroll {
    display: flex;
    overflow-x: auto;
    overscroll-behavior: none;
    position: relative;
    scrollbar-width: none;
  }

  .tab-scroll::-webkit-scrollbar {
    display: none;
  }

  .tab-highlight {
    background: var(--primary-main);
    border-radius: var(--radius-pill);
    bottom: 0;
    height: calc(var(--border-width) * var(--tab-highlight-thickness));
    inset-inline-start: 0;
    position: absolute;
    translate: 0 calc(50% + 0.5px);
    width: 0;
    z-index: 1;
  }

  .tab {
    background: transparent;
    border: 0;
    color: var(--sec-main);
    cursor: pointer;
    font: inherit;
    font-size: var(--font-size-label);
    font-weight: var(--font-weight-medium);
    margin: 0 var(--space-400);
    min-height: var(--target);
    padding: 0;
  }

  .tab[aria-selected='true'] {
    color: var(--primary-main);
    font-weight: var(--font-weight-bold);
  }
</style>
