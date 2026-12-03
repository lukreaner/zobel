<!--
  The row in a chat's settings that switches its link previews off (or on, in a space that has
  them off), and in a space's settings the same for all its chats (`space`).
-->
<script lang="ts">
  import { i18n } from '#lib/i18n.js';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';
  import Switch from '#lib/ui/primitives/Switch.svelte';

  import { roomShowsLinkPreviews, setRoomShowsLinkPreviews } from './room-link-previews.svelte.js';

  interface Props {
    roomId: string | null;
    /** In a space's settings: the choice for all its chats. */
    space?: boolean;
  }

  let { roomId, space = false }: Props = $props();
</script>

<SettingsRow
  title={i18n.t(space ? 'zobel.spaceLinkPreviewsTitle' : 'zobel.roomLinkPreviewsTitle')}
  description={i18n.t(space ? 'zobel.spaceLinkPreviewsHint' : 'zobel.roomLinkPreviewsHint')}
>
  <Switch
    checked={roomShowsLinkPreviews(roomId)}
    label={i18n.t(space ? 'zobel.spaceLinkPreviewsTitle' : 'zobel.roomLinkPreviewsTitle')}
    onCheckedChange={(checked) => {
      if (roomId) setRoomShowsLinkPreviews(roomId, checked);
    }}
  />
</SettingsRow>
