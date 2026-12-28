<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { on } from 'svelte/events';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import { isAndroid } from '#lib/platform/os.js';
  import { nextBoundary, publishWebQuiet } from '#lib/notifications/quiet.js';
  import { boundServerIdentity } from '#lib/notifications/room-names.js';
  import type { RoomListItemView } from '#src/generated/protocol';
  import { agenda } from './books.svelte.js';
  import { needsRooms, quietState, rulesFor, overrides, profiles } from './quiet.svelte.js';
  import { publishAndroidQuiet } from './android-quiet.js';

  const rooms = useRoomList();

  // A task or a guard change also updates the organizer. Only changed schedule
  // inputs should trigger a new room resolution.
  const settings = $derived(JSON.stringify([agenda.owner, profiles(), overrides()]));
  const scoped = $derived(profiles().some(needsRooms));
  let generation = $state(0);
  let snapshot: readonly RoomListItemView[] = [];
  let pending: ReturnType<typeof setTimeout> | undefined;
  let published = '';
  let writing = Promise.resolve();

  $effect(() => {
    void settings;
    void generation;
    clearTimeout(pending);
    pending = undefined;
    const owner = agenda.owner;
    const configured = untrack(profiles);
    const override = untrack(overrides);
    snapshot = scoped ? untrack(() => rooms.rooms) : [];
    const rules = rulesFor(snapshot, (id) => rooms.roomSpaces(id)?.containing ?? [], configured);
    const waiting = scoped && !snapshot.length && rooms.ready === false;
    const key = JSON.stringify([owner, rules, override, waiting]);
    if (key === published) return;
    published = key;
    quietState.rules = rules;
    quietState.override = override;
    quietState.now = Date.now();

    // Do not replace the receiver's last known space/network membership with
    // an empty snapshot while the newly opened app is still loading rooms.
    if (!owner || waiting) return;
    if (isAndroid()) {
      void publishAndroidQuiet(owner, rules, override);
    } else {
      const server = boundServerIdentity();
      writing = writing
        .then(() => publishWebQuiet(owner, rules, override, server))
        .catch(() => {
          // IndexedDB may be unavailable in private browsing.
        });
    }
  });

  // Plain schedules do not subscribe to the room list at all. For dynamic
  // scopes throttle recency changes without delaying user edits or letting a
  // busy timeline starve publication by constantly resetting the same timer.
  $effect(() => {
    if (!scoped || rooms.rooms === snapshot || pending !== undefined) return;
    pending = setTimeout(() => {
      pending = undefined;
      generation++;
    }, 750);
  });

  $effect(() => {
    const now = quietState.now;
    const next = nextBoundary(quietState.rules, quietState.override, now);
    if (next === undefined) return;
    const tick = () => {
      quietState.now = Date.now();
    };
    const timer = setTimeout(tick, Math.min(2147483647, Math.max(0, next - Date.now())));
    const visibility = on(document, 'visibilitychange', tick);
    const focus = on(window, 'focus', tick);
    return () => {
      clearTimeout(timer);
      visibility();
      focus();
    };
  });

  onDestroy(() => {
    clearTimeout(pending);
    quietState.rules = [];
    quietState.override = null;
  });
</script>
