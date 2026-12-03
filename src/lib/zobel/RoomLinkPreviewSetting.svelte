<!-- The row in a chat's settings that switches its link previews off. -->
<script lang="ts">
  import { i18n } from '#lib/i18n.js';
  import SettingsRow from '#lib/ui/primitives/SettingsRow.svelte';
  import Switch from '#lib/ui/primitives/Switch.svelte';

  import { roomShowsLinkPreviews, setRoomShowsLinkPreviews } from './room-link-previews.svelte.js';

  interface Props {
    roomId: string | null;
  }

  let { roomId }: Props = $props();
</script>

<SettingsRow
  title={i18n.t('zobel.roomLinkPreviewsTitle')}
  description={i18n.t('zobel.roomLinkPreviewsHint')}
>
  <Switch
    checked={roomShowsLinkPreviews(roomId)}
    label={i18n.t('zobel.roomLinkPreviewsTitle')}
    onCheckedChange={(checked) => {
      if (roomId) setRoomShowsLinkPreviews(roomId, checked);
    }}
  />
</SettingsRow>
