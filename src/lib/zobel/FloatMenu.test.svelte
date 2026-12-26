<script lang="ts">
  import ActionMenu from '#lib/ui/primitives/ActionMenu.svelte';
  import ActionMenuItem from '#lib/ui/primitives/ActionMenuItem.svelte';
  import ActionMenuSub from '#lib/ui/primitives/ActionMenuSub.svelte';

  let { x }: { x: number } = $props();
  const anchor = { getBoundingClientRect: () => new DOMRect(x, 366, 0, 0) };
</script>

<ActionMenu open label="Chat" {anchor} side="right" align="start">
  <ActionMenuSub label="Benachrichtigungen">
    {#snippet trigger()}Benachrichtigungen{/snippet}
    <ActionMenuItem onSelect={() => {}}>
      <span>Keine Benachrichtigungen, kein Punkt für ungelesene Nachrichten</span>
    </ActionMenuItem>
  </ActionMenuSub>
  <ActionMenuItem onSelect={() => {}}>Mit anderen Chats zusammenlegen</ActionMenuItem>
</ActionMenu>
