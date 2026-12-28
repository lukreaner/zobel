<script lang="ts">
  import FileTextIcon from 'phosphor-svelte/lib/FileTextIcon';
  import ImageIcon from 'phosphor-svelte/lib/ImageIcon';
  import type { SearchFilter } from '#src/generated/protocol';
  import { i18n } from '#lib/i18n.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import { formatFullTimestamp } from '#lib/ui/date-time.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import { snippetAround } from '#lib/features/search/highlight.js';
  import { queryWords } from '#lib/features/search/query-words.js';
  import { visibleRoom } from '#lib/zobel/ai/vision/catalogue.js';
  import { supportsText, searchText } from './text-search';
  import { ocr, ocrSearch } from '#lib/zobel/ai/ocr/search.svelte.js';

  let {
    query,
    filter,
    onOpen,
  }: {
    query: string;
    filter: SearchFilter;
    onOpen: (room: string, event: string) => void;
  } = $props();
  const rooms = useRoomList();
  let hits = $state.raw<ReturnType<typeof searchText>>([]);
  let limit = $state(4);
  let failed = $state(false);
  const visible = $derived(hits.filter((hit) => visibleRoom(rooms.byId(hit.room))));
  const terms = $derived([...queryWords(query), ...filter.phrases]);
  const parameters = $derived(JSON.stringify(filter));
  $effect(() => {
    const text = query.trim();
    const settings = JSON.parse(parameters) as SearchFilter;
    void ocr.revision;
    hits = [];
    limit = 4;
    failed = false;
    const service = ocrSearch();
    if (!service || !supportsText(settings) || (!text && !settings.phrases.length)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void service
        .search((rows, records) => searchText(rows, records, text, settings), controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) hits = result;
        })
        .catch(() => {
          if (!controller.signal.aborted) failed = true;
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });
</script>

{#if failed}
  <p role="status">{i18n.t('zobel.ocr.searchError')}</p>
{:else if visible.length}
  <section class="matches">
    <h2>{i18n.t('zobel.ocr.matches', { count: visible.length })}</h2>
    {#each visible.slice(0, limit) as hit (hit.key)}
      {const snippet = $derived(snippetAround(hit.text, terms))}
      <button type="button" class="hit" onclick={() => onOpen(hit.room, hit.event)}>
        {#if hit.kind === 'image'}<ImageIcon aria-hidden="true" />{:else}<FileTextIcon
            aria-hidden="true"
          />{/if}
        <span class="filename">{hit.filename}</span>
        <span class="room">{rooms.labelFor(hit.room)} · {formatFullTimestamp(hit.time)}</span>
        <span class="excerpt" dir="auto">
          {#if snippet.clippedStart}…{/if}{#each snippet.segments as part, index (index)}{#if part.match}<mark>
                {part.text}
              </mark>{:else}{part.text}{/if}{/each}{#if snippet.clippedEnd}…{/if}
        </span>
      </button>
    {/each}
    {#if visible.length > limit}
      <Button size="small" variant="ghost" onclick={() => (limit += 10)}>
        {i18n.t('zobel.ocr.more')}
      </Button>
    {/if}
  </section>
{/if}

<style>
  .matches {
    display: grid;
    gap: var(--space-100);
    justify-items: start;
    margin-block-end: var(--space-300);
  }

  h2 {
    font-size: var(--font-size-label);
    margin: 0;
  }

  .hit {
    align-items: center;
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
  }

  .hit > :global(svg) {
    color: var(--primary-main);
    grid-row: span 2;
  }

  .filename,
  .room {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .filename {
    font-weight: var(--font-weight-600);
  }

  .room {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
  }

  .excerpt {
    grid-column: 2;
    overflow-wrap: anywhere;
  }

  mark {
    background: transparent;
    color: var(--primary-main);
    font-weight: var(--font-weight-600);
  }
</style>
