<!--
  "One person, one chat": which chats are the same person's (people.svelte.ts). What could be is
  offered first, by name; the reader decides.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import CheckIcon from 'phosphor-svelte/lib/CheckIcon';

  import { i18n } from '#lib/i18n.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import Avatar from '#lib/ui/primitives/Avatar.svelte';
  import Button from '#lib/ui/primitives/Button.svelte';
  import ResponsiveDialog from '#lib/ui/primitives/ResponsiveDialog.svelte';
  import Select from '#lib/ui/primitives/Select.svelte';
  import Switch from '#lib/ui/primitives/Switch.svelte';
  import TextArea from '#lib/ui/primitives/TextArea.svelte';
  import { preferences } from '#lib/settings/preferences.svelte.js';
  import { sealing } from '#lib/zobel/sealing.svelte.js';
  import TextInput from '#lib/ui/primitives/TextInput.svelte';
  import { toasts } from '#lib/ui/toasts.svelte.js';
  import { soleFace } from '#lib/zobel/chat-faces.js';
  import { networkName } from '#lib/zobel/people/network.js';
  import {
    candidatesFor,
    NOTE_LIMIT,
    privateNote,
    saveNote,
    joinPerson,
    personOf,
    plainName,
    takeApart,
  } from '#lib/zobel/people/people.svelte.js';
  import { personSheet } from '#lib/zobel/people/sheet.svelte.js';

  const rooms = useRoomList();
  const SHOWN = 30;

  let shownId = $state<string | null>(null);
  let chosen = $state.raw<string[]>([]);
  let query = $state('');
  let preferred = $state('');
  let foldDuplicates = $state(false);
  let notes = $state<Record<string, string>>({});
  let networkOptions = $derived([
    { value: '', label: i18n.t('zobel.people.latest') },
    ...chosen.flatMap((id) => {
      const room = rooms.byId(id);
      return room ? [{ value: id, label: `${networkName(room)} · ${room.display_name}` }] : [];
    }),
  ]);
  let open = $derived(personSheet.roomId !== null);
  let person = $derived(personOf(shownId));
  let main = $derived(rooms.byId(person?.rooms[0] ?? shownId ?? ''));
  let candidates = $derived(main ? candidatesFor(main, rooms.rooms) : []);
  let found = $derived.by(() => {
    const wanted = plainName(query);
    return candidates
      .filter(
        ({ room, score }) =>
          chosen.includes(room.room_id) ||
          (wanted === '' ? true : plainName(room.display_name).includes(wanted)) ||
          (wanted === '' && score > 0)
      )
      .slice(0, SHOWN);
  });

  $effect(() => {
    const roomId = personSheet.roomId;
    if (roomId === null) return;
    // Live room previews and a sync pull must not reset a form being edited.
    untrack(() => {
      shownId = roomId;
      query = '';
      const known = personOf(roomId);
      preferred = known?.preferred ?? '';
      foldDuplicates = known?.foldDuplicates ?? false;
      const ids = known?.rooms ?? [roomId];
      notes = Object.fromEntries(
        ids.filter((id, index) => !index || privateNote(id)).map((id) => [id, privateNote(id)])
      );
      // Notes can be edited without joining a similarly named stranger.
      chosen = known?.rooms ?? [roomId];
    });
  });

  function close(): void {
    personSheet.roomId = null;
  }

  function toggle(roomId: string): void {
    if (preferred === roomId) preferred = '';
    chosen = chosen.includes(roomId) ? chosen.filter((id) => id !== roomId) : [...chosen, roomId];
  }

  function save(): void {
    if (!main) return;
    for (const [id, note] of Object.entries(notes)) saveNote(id, note);
    if (chosen.length > 1) {
      joinPerson([main.room_id, ...chosen.filter((id) => id !== main.room_id)], person?.id, {
        preferred,
        foldDuplicates,
      });
      toasts.info(i18n.t('zobel.people.joined', { name: main.display_name }));
    }
    close();
  }
</script>

<ResponsiveDialog
  bind:open={
    () => open,
    (next) => {
      if (!next) close();
    }
  }
  label={i18n.t('zobel.people.title')}
  closeLabel={i18n.t('common.close')}
>
  {#if main}
    <div class="zobel-person">
      <h2>{i18n.t('zobel.people.title')}</h2>
      <p class="hint">{i18n.t('zobel.people.hint', { name: main.display_name })}</p>
      {#if candidates.length > 8}
        <TextInput
          type="search"
          placeholder={i18n.t('zobel.people.find')}
          aria-label={i18n.t('zobel.people.find')}
          bind:value={query}
        />
      {/if}
      <ul>
        {#each found as { room, score } (room.room_id)}
          {const on = $derived(chosen.includes(room.room_id))}
          <li>
            <button
              type="button"
              role="checkbox"
              aria-checked={on}
              onclick={() => toggle(room.room_id)}
            >
              <Avatar
                id={room.room_id}
                src={room.display_avatar_url ?? soleFace(room)?.avatar_url ?? null}
                name={room.display_name}
                size="small"
              />
              <span class="text">
                <span class="name">{room.display_name}</span>
                <span class="network">
                  {score === 2
                    ? `${networkName(room)} · ${i18n.t('zobel.people.sameName')}`
                    : networkName(room)}
                </span>
              </span>
              <span class={['check', { on }]} aria-hidden="true">
                {#if on}<CheckIcon weight="bold" />{/if}
              </span>
            </button>
          </li>
        {:else}
          <li class="hint">{i18n.t('zobel.people.none')}</li>
        {/each}
      </ul>
      {#if chosen.length > 1}
        <div class="field">
          <span>{i18n.t('zobel.people.preferred')}</span>
          <Select
            aria-label={i18n.t('zobel.people.preferred')}
            items={networkOptions}
            bind:value={preferred}
          />
        </div>
        <div class="choice">
          <span>{i18n.t('zobel.people.fold')}</span>
          <Switch label={i18n.t('zobel.people.fold')} bind:checked={foldDuplicates} />
        </div>
      {/if}
      {#each Object.keys(notes) as id (id)}
        {const source = $derived(rooms.byId(id))}
        {const label = $derived(
          i18n.t('zobel.people.note', {
            name: source ? networkName(source) : main.display_name,
          })
        )}
        <div class="field">
          <span>{label}</span>
          <TextArea rows={3} maxlength={NOTE_LIMIT} aria-label={label} bind:value={notes[id]} />
        </div>
      {/each}
      <p class="hint">
        {i18n.t(
          !preferences.settingsSync
            ? 'zobel.organizer.local'
            : sealing.possible
              ? 'zobel.people.sync'
              : 'zobel.people.local'
        )}
      </p>
      <div class="actions">
        {#if person}
          <Button
            variant="ghost"
            onclick={() => {
              takeApart(person.id);
              close();
            }}
          >
            {i18n.t('zobel.people.apart')}
          </Button>
        {/if}
        <Button variant="primary" disabled={Boolean(person) && chosen.length < 2} onclick={save}>
          {i18n.t(person || chosen.length < 2 ? 'common.save' : 'zobel.people.join')}
        </Button>
      </div>
    </div>
  {/if}
</ResponsiveDialog>

<style>
  .zobel-person {
    display: grid;
    gap: var(--space-300);
    padding: 0 var(--space-300) var(--space-200);
    width: min(28rem, 100%);
  }

  .field {
    display: grid;
    gap: var(--space-100);
    min-width: 0;
  }

  .choice {
    align-items: center;
    display: flex;
    gap: var(--space-300);
    justify-content: space-between;
  }

  h2 {
    font-size: var(--font-size-label);
    font-weight: var(--font-weight-500);
    margin: 0;
  }

  .hint {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    margin: 0;
  }

  ul {
    display: grid;
    list-style: none;
    margin: 0;
    max-height: 30dvh;
    overflow-y: auto;
    padding: 0;
  }

  li button {
    align-items: center;
    background: none;
    border: 0;
    border-radius: var(--radius);
    color: inherit;
    cursor: pointer;
    display: flex;
    font: inherit;
    gap: var(--space-300);
    min-height: var(--target-hit);
    padding: var(--space-200);
    text-align: start;
    width: 100%;
  }

  li button:hover {
    background: var(--surface-container-hover);
  }

  .text {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .network {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
  }

  .check {
    align-items: center;
    border: var(--border-width) solid var(--surface-container-line);
    border-radius: 50%;
    display: inline-flex;
    flex: none;
    height: var(--icon-size-medium);
    justify-content: center;
    width: var(--icon-size-medium);
  }

  .check.on {
    background: var(--primary-main);
    border-color: transparent;
    color: var(--primary-on-main);
  }

  .actions {
    display: flex;
    gap: var(--space-200);
    justify-content: flex-end;
  }
</style>
