<script lang="ts">
  import { untrack } from 'svelte';
  import ResponsiveDialog from '#lib/ui/primitives/ResponsiveDialog.svelte';
  import Button from '#lib/ui/primitives/Button.svelte';
  import { toasts } from '#lib/ui/toasts.svelte.js';
  import { i18n } from '#lib/i18n.js';
  import {
    agenda,
    collections,
    folders,
    saveDialog,
    lanes,
    taskKey,
    clipKey,
    type Lane,
    type Clip,
  } from './books.svelte.js';
  import { say } from './copy.js';
  import SyncHint from './SyncHint.svelte';
  import './organizer.css';

  let target = $derived(saveDialog.target);
  let group = $state('');
  let name = $state('');
  let lane = $state<Lane>('reply');
  let note = $state('');
  let open = $derived(!!target);
  let current = $derived(target && agenda.get(taskKey(target.event)));
  let saved = $derived(current?.type === 'task' ? current : null);
  $effect(() => {
    if (!target) return;
    untrack(() => {
      group = folders()[0]?.id ?? '';
      name = '';
      lane = saved?.lane ?? (saveDialog.own ? 'waiting' : 'reply');
      note = saved?.note ?? '';
    });
  });
  function close() {
    saveDialog.target = null;
  }
  function saveClip() {
    if (!target) return;
    const id = group || crypto.randomUUID();
    const clip: Clip = { ...target, folder: id };
    const key = clipKey(id, target.event);
    if (!group && name.trim()) {
      // Save both records before the app can be suspended or the sync timer can run.
      collections.update([
        [id, { type: 'folder', name: name.trim(), created: Date.now() }],
        [key, clip],
      ]);
    } else if (collections.get(id)?.type === 'folder') {
      collections.put(key, clip);
    } else return;
    close();
    if (collections.storageError) toasts.error(say('storageError'));
    else toasts.info(say('saved'));
  }
  function saveTask() {
    if (!target) return;
    const { room, event, author, text, at } = target;
    agenda.put(taskKey(event), {
      type: 'task',
      room,
      event,
      author,
      text,
      at,
      lane,
      note: note.trim(),
    });
    close();
    if (agenda.storageError) toasts.error(say('storageError'));
    else toasts.info(say('saved'));
  }
</script>

<ResponsiveDialog
  bind:open={
    () => open,
    (v) => {
      if (!v) close();
    }
  }
  label={say('organize')}
  closeLabel={i18n.t('common.close')}
>
  {#if target}
    <div class="z-organizer save">
      <h2>{say('organize')}</h2>
      <blockquote dir="auto" class="quote">{target.text.slice(0, 200)}</blockquote>
      <div class="stack">
        <h3>{say('collections')}</h3>
        <select bind:value={group} aria-label={say('collections')}>
          {#each folders() as folder (folder.id)}<option value={folder.id}>
              {folder.name}
            </option>{/each}
          <option value="">{say('newFolder')}</option>
        </select>
        {#if !group}<input
            maxlength="80"
            bind:value={name}
            placeholder={say('folderName')}
            aria-label={say('folderName')}
          />{/if}
        <Button
          disabled={(group ? collections.get(group)?.type !== 'folder' : !name.trim()) ||
            !!collections.get(clipKey(group, target.event))}
          onclick={saveClip}
        >
          {say(collections.get(clipKey(group, target.event)) ? 'already' : 'add')}
        </Button>
      </div>
      <div class="stack">
        <h3>{say('inbox')}</h3>
        <select bind:value={lane} aria-label={say('inbox')}>
          {#each lanes as key (key)}<option value={key}>{say(key)}</option>{/each}
        </select>
        <input
          bind:value={note}
          maxlength="400"
          placeholder={say('note')}
          aria-label={say('note')}
        />
        <Button variant="secondary" onclick={saveTask}>{say(saved ? 'update' : 'track')}</Button>
      </div>
      <SyncHint />
    </div>
  {/if}
</ResponsiveDialog>

<style>
  .save {
    min-inline-size: min(24rem, 85vw);
    padding: var(--space-400);
    padding-block-start: var(--space-200);
  }
</style>
