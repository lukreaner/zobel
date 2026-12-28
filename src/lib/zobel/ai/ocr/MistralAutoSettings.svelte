<script lang="ts">
  import { i18n } from '#lib/i18n.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';
  import TextInput from '#lib/ui/primitives/TextInput.svelte';
  import { ocr, ocrSearch } from './search.svelte.js';

  const { hasKey }: { hasKey: boolean } = $props();
  const id = $props.id();
  const pageSize = 12;
  const fileTypes = ['images', 'pdfs'] as const;
  let expanded = $state(false);
  let query = $state('');
  let limit = $state(pageSize);
  let failed = $state(false);
  const rooms = $derived(ocrSearch()?.automaticRooms() ?? []);
  type Room = (typeof rooms)[number];
  const count = $derived(ocr.automatic.length);
  const filter = $derived(query.trim().toLowerCase());
  const matches = $derived(
    filter
      ? rooms.filter(
          (room) =>
            room.name.toLowerCase().includes(filter) || room.id.toLowerCase().includes(filter)
        )
      : rooms
  );
  const stopped = $derived(!['idle', 'scanning', 'running'].includes(ocr.autoStatus));
  let pending = $state.raw<{
    service: ReturnType<typeof ocrSearch>;
    room: Room;
    images: boolean;
    pdfs: boolean;
  } | null>(null);

  $effect(() => {
    if (!hasKey) pending = null;
  });

  function reset() {
    pending = null;
    limit = pageSize;
    failed = false;
  }

  function draft(room: Room) {
    return hasKey &&
      room.available &&
      pending?.service === ocrSearch() &&
      pending?.room.id === room.id &&
      pending.room.images === room.images &&
      pending.room.pdfs === room.pdfs
      ? pending
      : null;
  }

  function save(room: Room, images: boolean, pdfs: boolean) {
    pending = null;
    failed = !ocrSearch()?.setAutomatic(room.id, images, pdfs);
  }

  function toggle(room: Room, type: 'images' | 'pdfs', input: HTMLInputElement) {
    failed = false;
    // Revocations apply immediately, even if the key is missing or another change is pending.
    if (room[type]) {
      save(room, type !== 'images' && room.images, type !== 'pdfs' && room.pdfs);
      if (failed) input.checked = !!rooms.find((candidate) => candidate.id === room.id)?.[type];
      return;
    }
    const current = draft(room) ?? room;
    const next = { service: ocrSearch(), room, images: current.images, pdfs: current.pdfs };
    next[type] = input.checked;
    pending = next.images === room.images && next.pdfs === room.pdfs ? null : next;
  }

  function approve(room: Room) {
    const next = draft(room);
    if (next) save(room, next.images, next.pdfs);
  }
</script>

<SettingsRow id="zobel-ocr-mistral-auto" title={i18n.t('zobel.ocr.auto.title')}>
  {#snippet description()}
    <span role="status">
      {i18n.t('zobel.ocr.auto.count', { count })}
      {#if ocr.autoStatus !== 'idle'}
        · {i18n.t(`zobel.ocr.auto.status.${ocr.autoStatus}`)}
      {/if}
    </span>
  {/snippet}
  <Button
    size="small"
    aria-expanded={expanded}
    aria-controls={expanded ? id : undefined}
    onclick={() => {
      expanded = !expanded;
      query = '';
      reset();
    }}
  >
    {i18n.t(expanded ? 'zobel.ocr.auto.close' : 'zobel.ocr.auto.manage')}
  </Button>
</SettingsRow>
{#if expanded}
  <li class="settings-form" {id}>
    <p class="settings-note">{i18n.t('zobel.ocr.auto.scope')}</p>
    <p class="settings-note">{i18n.t('zobel.ocr.auto.device')}</p>
    {#if !hasKey}
      <p class="settings-note" role="status">{i18n.t('zobel.ocr.auto.needKey')}</p>
    {:else if stopped && count}
      <p class="settings-note">{i18n.t('zobel.ocr.auto.resumeHint')}</p>
      <Button size="small" onclick={() => ocrSearch()?.resumeAutomatic()}>
        {i18n.t('zobel.ocr.auto.resume')}
      </Button>
    {/if}
    <TextInput
      type="search"
      placeholder={i18n.t('zobel.ocr.auto.filter')}
      aria-label={i18n.t('zobel.ocr.auto.filter')}
      bind:value={query}
      oninput={reset}
    />
    {#if failed}
      <p class="settings-note" role="alert">{i18n.t('zobel.ocr.auto.failed')}</p>
    {/if}
    {#each matches.slice(0, limit) as room (room.id)}
      {const next = $derived(draft(room))}
      <fieldset>
        <legend>
          <bdi>{room.name}</bdi>
          {#if room.name !== room.id}
            <small class="settings-note"><bdi>{room.id}</bdi></small>
          {/if}
        </legend>
        <div class="controls">
          {#each fileTypes as type (type)}
            {const label = $derived(i18n.t(`zobel.ocr.auto.${type}`))}
            <label>
              <input
                type="checkbox"
                aria-label={`${label} · ${room.name} · ${room.id}`}
                checked={(next ?? room)[type]}
                disabled={!room[type] && (!hasKey || !room.available)}
                onchange={(event) => toggle(room, type, event.currentTarget)}
              />
              {label}
            </label>
          {/each}
        </div>
        {#if next}
          <div class="approval">
            <strong>{i18n.t('zobel.ocr.auto.confirm')}</strong>
            <p>{i18n.t('zobel.ocr.auto.warning')}</p>
            <div class="controls">
              <Button size="small" onclick={() => (pending = null)}>
                {i18n.t('zobel.organizer.cancel')}
              </Button>
              <Button size="small" variant="primary" onclick={() => approve(room)}>
                {i18n.t('zobel.ocr.auto.allow')}
              </Button>
            </div>
          </div>
        {:else if !room.available}
          <p class="settings-note">{i18n.t('zobel.ocr.auto.unavailable')}</p>
        {/if}
      </fieldset>
    {:else}
      <span role="status">{i18n.t('zobel.ocr.auto.empty')}</span>
    {/each}
    {#if limit < matches.length}
      <Button size="small" onclick={() => (limit += pageSize)}>
        {i18n.t('zobel.ocr.auto.more')}
      </Button>
    {/if}
  </li>
{/if}

<style>
  fieldset {
    border: 0;
    margin: 0;
    min-width: 0;
    padding: 0;
  }

  legend {
    font-weight: var(--font-weight-medium);
    max-width: 100%;
    overflow-wrap: anywhere;
    padding: 0;
  }

  small {
    display: block;
    font-weight: normal;
  }

  .controls,
  label {
    align-items: center;
    display: flex;
    gap: var(--space-150);
  }

  .controls {
    flex-wrap: wrap;
    gap: var(--space-200) var(--space-400);
  }

  label {
    cursor: pointer;
    min-height: var(--target-hit);
    overflow-wrap: anywhere;
  }

  label:has(:disabled) {
    cursor: default;
    opacity: var(--opacity-secondary);
  }

  .approval {
    background: var(--primary-container);
    border-radius: var(--radius);
    color: var(--primary-on-container);
    font-size: var(--font-size-small);
    overflow-wrap: anywhere;
    padding: var(--space-300);
  }

  .approval p {
    margin: var(--space-100) 0 var(--space-300);
  }
</style>
