<!--
  The chats and people whose name matches what is typed into message search, above the messages
  it finds. Sable keeps the two apart: its search page only looks through messages, and names
  are looked up under "Navigate". The matching is that page's own (`room-jump.ts`), so a chat
  with one other person is found by that person's name.
-->
<script lang="ts">
  import { i18n } from '#lib/i18n.js';
  import { roomSectionPath } from '#lib/rooms/permalink.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import Avatar from '#lib/ui/primitives/Avatar.svelte';
  import RoomIcon from '#lib/ui/primitives/RoomIcon.svelte';
  import UnreadBadge from '#lib/ui/primitives/UnreadBadge.svelte';
  import { fuzzyMatchParts } from '#lib/ui/shortcuts/fuzzy.js';
  import { filterRoomsByQuery, parentSpaceNames } from '#lib/ui/shortcuts/room-jump.js';
  import '#lib/ui/primitives/menu.css';

  import { hasFace, soleFace } from './chat-faces.js';

  interface Props {
    /** What has been typed, without the filters such as `in:` that only concern messages. */
    query: string;
  }

  let { query }: Props = $props();

  /** Enough to find the one that was meant, and few enough to leave the messages on screen. */
  const SHOWN = 5;

  const roomList = useRoomList();
  let text = $derived(query.trim());
  let matches = $derived(text === '' ? [] : filterRoomsByQuery(roomList.rooms, text, SHOWN));
  let parents = $derived(parentSpaceNames(roomList.rooms));
</script>

{#if matches.length > 0}
  <section class="zobel-chat-matches" aria-labelledby="zobel-chat-matches-title">
    <h2 id="zobel-chat-matches-title">{i18n.t('zobel.searchChats')}</h2>
    <ul>
      {#each matches as room (room.room_id)}
        {@const name = room.display_name}
        {@const avatar = room.display_avatar_url ?? soleFace(room)?.avatar_url ?? null}
        {@const lettered = !avatar && hasFace(room)}
        {@const parent = parents.get(room.room_id)}
        <li>
          <!-- eslint-disable svelte/no-navigation-without-resolve -- roomSectionPath() resolves the route itself -->
          <a
            class="menu-item match selection-highlight"
            href={roomSectionPath(roomList.rooms, room.room_id)}
            draggable="false"
          >
            <Avatar
              class={['match-avatar', { glyph: !avatar && !lettered }]}
              size="small"
              id={avatar || lettered ? room.room_id : null}
              src={avatar}
              {name}
              uniform
              children={lettered ? undefined : symbol}
            />
            {#snippet symbol()}
              <RoomIcon
                roomKind={room.room_kind}
                hasParent={parents.has(room.room_id)}
                joinRule={room.join_rule}
              />
            {/snippet}
            <span class="text">
              <span class="name"
                >{#each fuzzyMatchParts(name, text) as part, index (index)}{#if part.match}<mark
                      >{part.text}</mark
                    >{:else}{part.text}{/if}{/each}</span
              >
              {#if parent}<span class="parent">{parent}</span>{/if}
            </span>
            <UnreadBadge
              counts={roomList.badgeUnreadFor(room)}
              dm={room.is_direct}
              aria-hidden="true"
            />
          </a>
          <!-- eslint-enable svelte/no-navigation-without-resolve -->
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .zobel-chat-matches {
    display: grid;
    gap: var(--space-100);
    padding-block: var(--space-200);
  }

  h2 {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    font-weight: var(--font-weight-600);
    margin: 0;
    padding-inline: var(--space-200);
  }

  ul {
    display: grid;
    gap: var(--space-100);
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .match {
    --menu-item-height: var(--control-height-500);
    --menu-item-gap: var(--space-300);

    text-decoration: none;
  }

  .text {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  .name,
  .parent {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .parent {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
  }

  mark {
    background: transparent;
    color: var(--primary-main);
    font-weight: var(--font-weight-600);
  }
</style>
