import type { CoreClient } from '#lib/core/client.svelte.js';
import { IMAGE_EVENT, type ShareLimit, merge, pack, unpack, type Index } from './vectors';

export type SyncStatus = 'idle' | 'busy' | 'locked' | 'error' | 'limited';
export type Records = { index: Index; clearedAt: number; share: ShareLimit };

// Pull before push so an empty device cannot replace the computer's index.
// Use the sealed RPC exclusively, with a second owner/key guard in the Rust core.
export async function exchange(
  core: CoreClient,
  owner: string,
  records: Records,
  active: () => boolean,
  changed: () => void
): Promise<SyncStatus> {
  const valid = () =>
    active() && core.session?.user_id === owner && core.encryption?.account_data_key;
  if (!valid()) return 'locked';
  const sealed = await core.rpc.account.sealedData({ event_type: IMAGE_EVENT });
  if (
    !valid() ||
    !sealed.can_seal ||
    sealed.state === 'locked' ||
    (sealed.state === 'plain' && sealed.content !== null)
  )
    return 'locked';
  const remote = unpack(owner, sealed.content);
  const since = Math.max(remote.clearedAt, records.clearedAt);
  const newer =
    remote.share.updated > records.share.updated ||
    (remote.share.updated === records.share.updated && remote.share.count > records.share.count);
  if (newer) records.share = remote.share;
  if (merge(records.index, remote.index, since) || since > records.clearedAt || newer) {
    records.clearedAt = since;
    changed();
  }
  const content = pack(owner, since, records.index, records.share);
  if (
    valid() &&
    JSON.stringify(content) !==
      JSON.stringify(pack(owner, remote.clearedAt, remote.index, remote.share))
  ) {
    await core.rpc.account.setSealedData({ event_type: IMAGE_EVENT, content });
  }
  return records.index.size > records.share.count ? 'limited' : 'idle';
}
