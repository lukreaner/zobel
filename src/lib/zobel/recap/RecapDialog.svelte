<script lang="ts">
  import { on } from 'svelte/events';
  import { onMount } from 'svelte';
  import ArrowUpRightIcon from 'phosphor-svelte/lib/ArrowUpRightIcon';
  import SpeakerHighIcon from 'phosphor-svelte/lib/SpeakerHighIcon';
  import StopIcon from 'phosphor-svelte/lib/StopIcon';
  import XIcon from 'phosphor-svelte/lib/XIcon';
  import type { SearchHitView, TimelineItemView } from '#src/generated/protocol';
  import { EMPTY_SEARCH_FILTER, searchMessages } from '#lib/core/api/search.svelte.js';
  import { useCoreClient } from '#lib/core/context.js';
  import { currentLocale, i18n } from '#lib/i18n.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import DialogFrame from '#lib/ui/primitives/DialogFrame.svelte';
  import IconButton from '#lib/ui/primitives/IconButton.svelte';
  import { transcriptOf } from '../ai/transcripts.svelte.js';
  import { collectLines, groupedHighlights } from './summary.js';

  let {
    roomId,
    name,
    items,
    marker,
    unread,
    onJump,
    onClose,
  }: {
    roomId: string;
    name: string;
    items: readonly TimelineItemView[];
    marker: string | null;
    unread: number;
    onJump: (event: string) => void;
    onClose: () => void;
  } = $props();
  const core = useCoreClient();
  const locale = $derived(currentLocale());
  const clock = $derived(
    new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
  );
  let hits = $state.raw<SearchHitView[]>([]);
  let fetching = $state(true);
  let timelineOnly = $state(false);
  let recent = $state(false);
  let reading = $state(false);
  let voices = $state.raw<SpeechSynthesisVoice[]>([]);
  let failed = $state(false);
  const localVoice = $derived(
    voices.find(
      (voice) =>
        voice.localService &&
        voice.lang.toLowerCase().split(/[-_]/u)[0] === locale.toLowerCase().split('-')[0]
    )
  );
  const batch = $derived(
    collectLines({
      roomId,
      items,
      hits,
      marker,
      unread,
      owner: core.session?.user_id ?? '',
      displayName: (sender) =>
        core.profile(sender)?.display_name || sender.split(':')[0].replace(/^@/u, ''),
      transcript: (id) => transcriptOf(id)?.text,
    })
  );
  const useUnread = $derived(!recent && batch.unread.length > 0);
  const lines = $derived(useUnread ? batch.unread : batch.lines.slice(-50));
  const groups = $derived(groupedHighlights(lines));
  const media = $derived(lines.reduce((sum, line) => sum + (line.mediaCount ?? 0), 0));
  const firstMedia = $derived(lines.find((line) => line.mediaCount));
  let utterance: SpeechSynthesisUtterance | undefined;

  function stopReading() {
    if (!utterance) return;
    utterance = undefined;
    reading = false;
    window.speechSynthesis.cancel();
  }

  function read() {
    if (reading) return stopReading();
    // Only use a local voice. A system default can be a cloud service.
    if (!localVoice) return;
    const voice = localVoice;
    const next = new SpeechSynthesisUtterance(
      groups
        .map(({ kind, excerpts }) =>
          [
            i18n.t(`zobel.recap.${kind}`),
            ...excerpts.map((line) => line.sender + '. ' + line.text),
          ].join('. ')
        )
        .join('. ')
    );
    next.lang = voice.lang;
    next.voice = voice;
    failed = false;
    next.onend = () => {
      if (utterance === next) {
        reading = false;
        utterance = undefined;
      }
    };
    next.onerror = () => {
      if (utterance === next) {
        failed = true;
        reading = false;
        utterance = undefined;
      }
    };
    utterance = next;
    reading = true;
    window.speechSynthesis.speak(next);
  }

  function jump(id: string) {
    onClose();
    onJump(id);
  }

  onMount(() => {
    let active = true;
    const owner = core.session?.user_id;
    const account = core.session?.account_id;
    const synthesis = window.speechSynthesis;
    const updateVoices = () => {
      voices = synthesis?.getVoices() ?? [];
    };
    const off = synthesis ? on(synthesis, 'voiceschanged', updateVoices) : undefined;
    updateVoices();
    // The local index fills gaps when the room only loaded part of a long backlog.
    // Always retain a usable preview if indexing is off or interrupted.
    async function load() {
      if (!owner) return;
      const limit = Math.min(500, Math.max(unread + 1, 50));
      const rows: SearchHitView[] = [];
      while (rows.length < limit) {
        const size = Math.min(100, limit - rows.length);
        const page = await searchMessages(core.rpc, '', {
          filter: {
            ...EMPTY_SEARCH_FILTER,
            rooms: [roomId],
            state_events: false,
            in_thread: false,
          },
          order: 'recent',
          limit: size,
          offset: rows.length,
          context: 0,
        });
        if (!active || core.session?.account_id !== account) return;
        rows.push(...page.hits);
        if (page.hits.length < size || page.hits.some((hit) => hit.event_id === marker)) break;
      }
      if (active) hits = rows;
    }
    void load()
      .catch(() => {
        if (active) timelineOnly = true;
      })
      .finally(() => {
        if (active) fetching = false;
      });
    return () => {
      active = false;
      stopReading();
      off?.();
    };
  });
</script>

<DialogFrame
  open
  variant="verification"
  label={i18n.t('zobel.recap.title')}
  onOpenChange={(open) => {
    if (!open) onClose();
  }}
>
  <section class="recap">
    <header>
      <div>
        <h2>{i18n.t('zobel.recap.title')}</h2>
        <bdi>{name}</bdi>
      </div>
      <IconButton size="small" variant="ghost" label={i18n.t('common.close')} onclick={onClose}>
        <XIcon />
      </IconButton>
    </header>
    <div class="scopes">
      {#if batch.unread.length}
        <Button
          size="small"
          variant={useUnread ? 'primary' : 'secondary'}
          aria-pressed={useUnread}
          onclick={() => {
            stopReading();
            recent = false;
          }}
        >
          {i18n.t('zobel.recap.unread')}
        </Button>
      {/if}
      <Button
        size="small"
        variant={!useUnread ? 'primary' : 'secondary'}
        aria-pressed={!useUnread}
        onclick={() => {
          stopReading();
          recent = true;
        }}
      >
        {i18n.t('zobel.recap.recent')}
      </Button>
    </div>
    <p class="note" role="status">
      {#if fetching}
        {i18n.t('zobel.recap.searching')}
      {:else}
        {i18n.t('zobel.recap.scope', { count: lines.length })}
        {#if timelineOnly || (useUnread && lines.length < unread)}{i18n.t(
            'zobel.recap.partial'
          )}{/if}
        {#if useUnread && batch.approximate}{i18n.t('zobel.recap.approximate')}{/if}
      {/if}
    </p>
    <div class="highlights">
      {#each groups as group (group.kind)}
        <h3>{i18n.t(`zobel.recap.${group.kind}`)}</h3>
        {#each group.excerpts as line (line.id)}
          <button type="button" class="excerpt" onclick={() => jump(line.id)}>
            <span class="byline">
              <bdi>{line.sender}</bdi>
              <time>{clock.format(line.at)}</time>
              <ArrowUpRightIcon aria-hidden="true" size={16} />
            </span>
            <span class="passage-text" dir="auto">{line.text}</span>
          </button>
        {/each}
      {:else}
        {#if !fetching && !firstMedia}<p>{i18n.t('zobel.recap.empty')}</p>{/if}
      {/each}
      {#if firstMedia}
        <button type="button" class="media" onclick={() => firstMedia && jump(firstMedia.id)}>
          {i18n.t('zobel.recap.attachments', { count: media })}
          <ArrowUpRightIcon aria-hidden="true" size={16} />
        </button>
      {/if}
    </div>
    {#if groups.length}
      {#if localVoice}
        <Button size="small" disabled={fetching} onclick={read}>
          {#if reading}<StopIcon />{i18n.t('zobel.recap.stop')}{:else}<SpeakerHighIcon />{i18n.t(
              'zobel.recap.listen'
            )}{/if}
        </Button>
      {/if}
      {#if !localVoice || failed}<p class="note">{i18n.t('zobel.recap.noVoice')}</p>{/if}
    {/if}
  </section>
</DialogFrame>

<style>
  .recap {
    display: flex;
    flex-direction: column;
    gap: var(--space-300);
    inline-size: 30rem;
    min-block-size: 0;
  }

  header,
  .scopes,
  .byline,
  .media {
    align-items: center;
    display: flex;
    gap: var(--space-150);
  }

  header {
    justify-content: space-between;
    overflow-wrap: anywhere;
  }

  h2,
  p {
    margin: 0;
  }

  h2 {
    font-size: var(--font-size-heading);
  }

  header bdi,
  .note,
  time {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
  }

  .scopes,
  .byline {
    flex-wrap: wrap;
  }

  .highlights {
    overflow: auto;
    overscroll-behavior: contain;
    padding: var(--space-050);
  }

  .excerpt,
  .media {
    appearance: none;
    background: transparent;
    border: 0;
    border-radius: var(--radius);
    box-sizing: border-box;
    color: inherit;
    cursor: pointer;
    font: inherit;
    inline-size: 100%;
    padding: var(--space-200);
    text-align: start;
  }

  .excerpt {
    display: grid;
    gap: var(--space-100);
    overflow-wrap: anywhere;
  }

  h3 {
    font-size: var(--font-size-small);
    margin: var(--space-100) var(--space-200) 0;
  }

  h3,
  .media {
    color: var(--primary-main);
  }

  .excerpt:is(:hover, :focus-visible),
  .media:is(:hover, :focus-visible) {
    background: var(--surface-container-hover);
  }

  .excerpt + .excerpt {
    border-block-start: var(--border-width) solid var(--surface-container-line);
  }

  .byline {
    font-size: var(--font-size-small);
  }

  .byline bdi {
    font-weight: var(--font-weight-bold);
  }

  time {
    margin-inline-start: auto;
  }

  .passage-text {
    border-inline-start: 2px solid var(--primary-main);
    line-height: var(--line-height-body);
    padding-inline-start: var(--space-200);
  }
</style>
