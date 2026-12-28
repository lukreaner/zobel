// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { CoreClient } from '#lib/core/client.svelte.js';
import { TRANSCRIPT_EVENT, startTranscriptSync, transcriptSnapshot } from './transcript-sync.js';
import {
  enableTranscriptSync,
  forgetAllTranscripts,
  rememberTranscript,
  setTranscriptSyncLimit,
  transcriptOf,
  transcriptSync,
  useTranscriptAccount,
} from './transcripts.svelte.js';

const owner = '@test:example.org';
const value = { at: 100, text: 'Hallo', engine: 'whisper', language: 'de' } as const;
let stop: (() => void) | undefined;
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  useTranscriptAccount(owner);
  enableTranscriptSync(true);
});
afterEach(() => {
  stop?.();
  useTranscriptAccount(null);
  vi.useRealTimers();
});

function device() {
  let content: unknown = null;
  const sealedData = vi.fn(() =>
    Promise.resolve({
      can_seal: true,
      state: content ? 'sealed' : 'plain',
      content,
    })
  );
  const setSealedData = vi.fn((request: { content: unknown }) => {
    content = request.content;
    return Promise.resolve();
  });
  let notify = () => {};
  const core = {
    session: { user_id: owner },
    encryption: { account_data_key: true },
    rpc: { account: { sealedData, setSealedData } },
    subscribeEvents: (cb: (event: unknown) => void) => {
      notify = () => {
        cb({ type: 'account_data_changed', event_type: TRANSCRIPT_EVENT });
      };
      return () => {};
    },
  } as unknown as CoreClient;
  return {
    start() {
      stop = startTranscriptSync(core, owner);
    },
    notify() {
      notify();
    },
    sealedData,
    setSealedData,
  };
}

test('encrypted account data carries only voice transcripts between devices, including a sync clear', async () => {
  rememberTranscript('$voice', { ...value, collapsed: true });
  rememberTranscript('local-echo', value);
  const account = device();
  account.start();
  await vi.advanceTimersByTimeAsync(1);
  expect(account.setSealedData).toHaveBeenCalledWith({
    event_type: TRANSCRIPT_EVENT,
    content: { owner, clearedAt: 0, v: 1, entries: [['$voice', value]] },
  });
  stop?.();
  useTranscriptAccount(null);
  localStorage.clear();
  useTranscriptAccount(owner);
  expect(transcriptSync.enabled).toBe(false);
  enableTranscriptSync(true);
  account.start();
  await vi.advanceTimersByTimeAsync(1);
  expect(transcriptOf('$voice')).toEqual(value);
  expect(account.setSealedData).toHaveBeenCalledTimes(1);
  const clearedAt = Date.now();
  forgetAllTranscripts();
  await vi.advanceTimersByTimeAsync(1400);
  expect(account.setSealedData).toHaveBeenLastCalledWith({
    event_type: TRANSCRIPT_EVENT,
    content: { owner, clearedAt, v: 1, entries: [] },
  });
  expect(transcriptOf('$voice')).toBeUndefined();
});

test.each([
  { state: 'locked', can_seal: true, content: null },
  { state: 'plain', can_seal: false, content: null },
  { state: 'plain', can_seal: true, content: {} },
])('never overwrites unavailable or plaintext data (%j)', async (sealed) => {
  const account = device();
  account.sealedData.mockResolvedValue(sealed);
  rememberTranscript('$a', value);
  account.start();
  await vi.advanceTimersByTimeAsync(1);
  expect(account.setSealedData).not.toHaveBeenCalled();
  expect(transcriptSync.status).toBe('locked');
});

test('a remote update and concurrent local change are merged. Account changes isolate the cache', async () => {
  const account = device();
  account.start();
  await vi.advanceTimersByTimeAsync(1);
  rememberTranscript('$a', value);
  account.sealedData.mockResolvedValue({
    state: 'sealed',
    can_seal: true,
    content: { owner, v: 1, clearedAt: 0, entries: [['$b', value]] },
  });
  account.notify();
  await vi.advanceTimersByTimeAsync(200);
  expect(transcriptOf('$b')).toEqual(value);
  expect(account.setSealedData).toHaveBeenCalledWith({
    event_type: TRANSCRIPT_EVENT,
    content: {
      owner,
      v: 1,
      clearedAt: 0,
      entries: [
        ['$a', value],
        ['$b', value],
      ],
    },
  });
  useTranscriptAccount('@elsewhere:example.org');
  expect(transcriptOf('$a')).toBeUndefined();
  expect(transcriptSync.enabled).toBe(false);
  useTranscriptAccount(owner);
  expect(transcriptOf('$b')).toEqual(value);
  expect(transcriptSync.enabled).toBe(true);
});

test('offline changes are retried, disabling sync stops further uploads', async () => {
  const account = device();
  account.sealedData.mockRejectedValueOnce(new Error('offline'));
  rememberTranscript('$a', value);
  account.start();
  await vi.advanceTimersByTimeAsync(1);
  expect(transcriptSync.status).toBe('error');
  await vi.advanceTimersByTimeAsync(60001);
  expect(account.setSealedData).toHaveBeenCalledTimes(1);
  rememberTranscript('$b', value);
  enableTranscriptSync(false);
  await vi.advanceTimersByTimeAsync(2000);
  expect(account.setSealedData).toHaveBeenCalledTimes(1);
});

test('UTF-8 budget prioritises recent transcripts and leaves the local originals intact', () => {
  rememberTranscript('$older', { ...value, text: 'ä'.repeat(15000) });
  rememberTranscript('$new', { ...value, at: 101, text: 'ä'.repeat(15000) });
  const { snapshot, limited } = transcriptSnapshot(owner);
  expect(limited).toBe(true);
  expect(snapshot.entries.map(([id]) => id)).toEqual(['$new']);
  expect(transcriptOf('$older')).toBeDefined();
});

test('ignores a pull that finishes after the account changes', async () => {
  const account = device();
  account.sealedData.mockResolvedValue({
    state: 'sealed',
    can_seal: true,
    content: { owner, v: 1, clearedAt: 0, entries: [['$private', value]] },
  });
  account.start();
  useTranscriptAccount('@other:example.org');
  stop?.();
  enableTranscriptSync(true);
  await vi.advanceTimersByTimeAsync(1);
  expect(transcriptOf('$private')).toBeUndefined();
  expect(account.setSealedData).not.toHaveBeenCalled();
});

test('rejects a document with a different owner without uploading or importing anything', async () => {
  const account = device();
  account.sealedData.mockResolvedValue({
    state: 'sealed',
    can_seal: true,
    content: { owner: '@other:example.org', v: 1, clearedAt: 0, entries: [['$private', value]] },
  });
  account.start();
  await vi.advanceTimersByTimeAsync(1);
  expect(transcriptOf('$private')).toBeUndefined();
  expect(account.setSealedData).not.toHaveBeenCalled();
  expect(transcriptSync.status).toBe('error');
});

test('the account limit travels with encrypted transcripts, including one over 40 kB', async () => {
  const account = device();
  const long = { ...value, text: '🚘'.repeat(16000) };
  rememberTranscript('$long', long);
  expect(transcriptSync.limitKb).toBe(40);
  expect(transcriptSnapshot(owner).limited).toBe(true);
  setTranscriptSyncLimit(100);
  account.start();
  await vi.advanceTimersByTimeAsync(1);
  expect(account.setSealedData).toHaveBeenCalledWith({
    event_type: TRANSCRIPT_EVENT,
    content: { owner, v: 1, clearedAt: 0, limitKb: 100, entries: [['$long', long]] },
  });
  stop?.();
  useTranscriptAccount(null);
  localStorage.clear();
  useTranscriptAccount(owner);
  enableTranscriptSync(true);
  account.start();
  await vi.advanceTimersByTimeAsync(1);
  expect(transcriptSync.limitKb).toBe(100);
  expect(transcriptOf('$long')).toEqual(long);
  expect(account.setSealedData).toHaveBeenCalledTimes(1);

  setTranscriptSyncLimit(20);
  await vi.advanceTimersByTimeAsync(1300);
  expect(account.setSealedData).toHaveBeenLastCalledWith({
    event_type: TRANSCRIPT_EVENT,
    content: { owner, v: 1, clearedAt: 0, limitKb: 20, entries: [] },
  });
  expect(transcriptSync.status).toBe('limited');
  expect(transcriptOf('$long')).toEqual(long);
  setTranscriptSyncLimit(40);
  await vi.advanceTimersByTimeAsync(1300);
  expect(account.setSealedData).toHaveBeenLastCalledWith({
    event_type: TRANSCRIPT_EVENT,
    content: { owner, v: 1, clearedAt: 0, entries: [] },
  });
});

test('a pending size change survives a rejected upload and is isolated by account', async () => {
  const account = device();
  account.setSealedData.mockRejectedValueOnce(new Error('too large'));
  setTranscriptSyncLimit(250);
  account.start();
  await vi.advanceTimersByTimeAsync(1);
  expect(transcriptSync.status).toBe('uploadError');
  stop?.();
  useTranscriptAccount('@other:example.org');
  expect(transcriptSync.limitKb).toBe(40);
  useTranscriptAccount(owner);
  expect(transcriptSync.limitKb).toBe(250);
  account.start();
  await vi.advanceTimersByTimeAsync(1);
  expect(account.setSealedData).toHaveBeenLastCalledWith({
    event_type: TRANSCRIPT_EVENT,
    content: { owner, v: 1, clearedAt: 0, limitKb: 250, entries: [] },
  });
  expect(transcriptSync.status).toBe('idle');
});

test('invalid sizes neither override the local setting nor replace an unsupported remote format', async () => {
  setTranscriptSyncLimit(10);
  setTranscriptSyncLimit(0);
  setTranscriptSyncLimit(9999999);
  expect(transcriptSync.limitKb).toBe(10);
  const account = device();
  account.sealedData.mockResolvedValue({
    state: 'sealed',
    can_seal: true,
    content: { owner, v: 1, clearedAt: 0, limitKb: 9999999, entries: [] },
  });
  account.start();
  await vi.advanceTimersByTimeAsync(1);
  expect(transcriptSync.status).toBe('error');
  expect(account.setSealedData).not.toHaveBeenCalled();
});

test('encrypted sync keeps Whisper timing on another device without storing duplicate text', async () => {
  const timed = {
    ...value,
    text: 'Hi 😄 Grüße!',
    cues: [
      [0, 0],
      [6, 1400],
    ] as [number, number][],
  };
  rememberTranscript('$voice', timed);
  const account = device();
  account.start();
  await vi.advanceTimersByTimeAsync(1);
  stop?.();
  useTranscriptAccount(null);
  localStorage.clear();
  useTranscriptAccount(owner);
  enableTranscriptSync(true);
  account.start();
  await vi.advanceTimersByTimeAsync(1);
  expect(transcriptOf('$voice')).toEqual(timed);
  expect(account.setSealedData).toHaveBeenCalledTimes(1);
});
