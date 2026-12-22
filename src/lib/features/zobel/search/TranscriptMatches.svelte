<!--
  In message search: the voice messages in whose transcript the words were said, above the
  messages the search itself finds (transcript-search.ts).
-->
<script lang="ts">
  import MicrophoneIcon from 'phosphor-svelte/lib/MicrophoneIcon';
  import { untrack } from 'svelte';

  import type { SearchFilter } from '#src/generated/protocol';
  import { useCoreClient } from '#lib/core/context.js';
  import { snippetAround } from '../../search/highlight';
  import { queryWords } from '../../search/query-words';
  import { i18n } from '#lib/i18n.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import { formatFullTimestamp } from '#lib/ui/date-time.js';
  import Button from '#lib/ui/primitives/Button.svelte';

  import {
    coversTranscripts,
    placesOf,
    searchTranscripts,
    type TranscriptPlace,
  } from './transcript-search';
  import { localTranscripts } from '#lib/zobel/ai/transcripts.svelte.js';

  interface Props {
    query: string;
    filter: SearchFilter;
    /** How many messages the search index knows: grows while it is being built. */
    indexed: number;
    /** The name shown for a sender. */
    nameOf: (userId: string) => string;
    onOpen: (room: string, event: string) => void;
  }

  let { query, filter, indexed, nameOf, onOpen }: Props = $props();

  const SHOWN = 5;
  /** An index being built changes all the time. */
  const AGAIN_MS = 1500;
  let looked = false;
  const core = useCoreClient();
  const rooms = useRoomList();

  let places = $state.raw<ReadonlyMap<string, TranscriptPlace>>(new Map());
  let limit = $state(SHOWN);
  let asked = $derived(
    (query.trim() !== '' || filter.phrases.length > 0) && coversTranscripts(filter)
  );
  let transcripts = $derived(localTranscripts().entries);
  let hits = $derived(
    asked
      ? searchTranscripts(transcripts, places, query, filter).filter(
          (hit) => rooms.byId(hit.room)?.state === 'joined'
        )
      : []
  );
  let terms = $derived([...queryWords(query), ...filter.phrases]);

  // Where the voice messages are is only looked up once somebody searches, and again only for
  // transcripts that came since, or that the index did not know yet.
  $effect(() => {
    if (!asked) return;
    void indexed;
    const missing = new Set(
      transcripts.map(([event]) => event).filter((event) => !untrack(() => places).has(event))
    );
    if (missing.size === 0) return;
    let active = true;
    const timer = setTimeout(
      () => {
        looked = true;
        void placesOf(core, missing, () => active)
          .then((found) => {
            if (active && found.size > 0) places = new Map([...untrack(() => places), ...found]);
          })
          .catch((error: unknown) => {
            console.debug('[zobel ai] the voice messages could not be looked up', error);
          });
      },
      looked ? AGAIN_MS : 0
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  });

  $effect(() => {
    void query;
    limit = SHOWN;
  });
</script>

{#if hits.length > 0}
  <section class="zobel-transcript-matches" aria-labelledby="zobel-transcript-matches-title">
    <h2 id="zobel-transcript-matches-title">
      {i18n.t('zobel.ai.searchMatches', { count: hits.length })}
    </h2>
    <ul>
      {#each hits.slice(0, limit) as hit (hit.event)}
        {@const snippet = snippetAround(hit.text, terms)}
        <li>
          <button type="button" class="hit" onclick={() => onOpen(hit.room, hit.event)}>
            <MicrophoneIcon aria-hidden="true" />
            <span class="where">
              <strong>{nameOf(hit.sender)}</strong>
              <span class="room">{rooms.labelFor(hit.room)}</span>
              <time>{formatFullTimestamp(hit.sent)}</time>
            </span>
            <span class="said" dir="auto">
              {#if snippet.clippedStart}…{/if}{#each snippet.segments as part, index (index)}{#if part.match}<mark>
                    {part.text}
                  </mark>{:else}{part.text}{/if}{/each}{#if snippet.clippedEnd}…{/if}
            </span>
          </button>
        </li>
      {/each}
    </ul>
    {#if hits.length > limit}
      <Button size="small" variant="ghost" onclick={() => (limit += 10)}>
        {i18n.t('zobel.vision.more')}
      </Button>
    {/if}
  </section>
{/if}

<style>
  .zobel-transcript-matches {
    display: grid;
    gap: var(--space-150);
    justify-items: start;
    margin-block-end: var(--space-300);
  }

  h2 {
    font-size: var(--font-size-label);
    margin: 0;
  }

  ul {
    display: grid;
    gap: var(--space-100);
    list-style: none;
    margin: 0;
    padding: 0;
    width: 100%;
  }

  .hit {
    background: var(--surface-container);
    border: 0;
    border-radius: var(--radius);
    color: var(--surface-on-container);
    cursor: pointer;
    display: grid;
    font: inherit;
    gap: var(--space-050) var(--space-200);
    grid-template-columns: auto minmax(0, 1fr);
    padding: var(--space-200) var(--space-300);
    text-align: start;
    width: 100%;
  }

  .hit:hover {
    background: var(--surface-container-hover);
  }

  .hit:focus-visible {
    outline: var(--focus-ring-width) solid var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .hit > :global(svg) {
    color: var(--primary-main);
    grid-row: span 2;
    height: var(--icon-size-small);
    margin-block-start: var(--space-050);
    width: var(--icon-size-small);
  }

  .where {
    align-items: baseline;
    color: var(--surface-var-on-container);
    display: flex;
    flex-wrap: wrap;
    font-size: var(--font-size-small);
    gap: 0 var(--space-200);
    min-width: 0;
  }

  .where strong {
    color: var(--surface-on-container);
  }

  .room {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  time {
    margin-inline-start: auto;
  }

  .said {
    grid-column: 2;
    line-height: var(--line-height-body);
    overflow-wrap: anywhere;
  }

  mark {
    background: transparent;
    color: var(--primary-main);
    font-weight: var(--font-weight-600);
  }
</style>
