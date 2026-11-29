<script lang="ts">
  import type { ClassValue } from 'svelte/elements';

  import type { GroupMemberView } from '#src/generated/protocol';

  import Avatar from '#lib/ui/primitives/Avatar.svelte';

  /**
   * The one other person of a chat that has no picture of its own, drawn where the chat's picture
   * would be. See `chat-faces.ts`.
   */
  let { member, class: className }: { member: GroupMemberView; class?: ClassValue } = $props();
</script>

<Avatar
  class={className}
  id={member.user_id}
  src={member.avatar_url}
  name={member.name ?? member.user_id}
  size="small"
  uniform
/>
