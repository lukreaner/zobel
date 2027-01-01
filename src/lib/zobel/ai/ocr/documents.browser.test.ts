import { strToU8, zipSync } from 'fflate';
import { expect, onTestFinished, test, vi } from 'vitest';
import { deleteDB } from 'idb';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import type { CoreClient } from '#lib/core/client.svelte.js';
import type { RoomListItemView } from '#src/generated/protocol';
import { reloadAiSettings, updateAiSettings } from '../settings.svelte.js';
import { readDocument } from './documents';
import { OCR_EVENT, snapshot, unpack } from './index';
import { ocr, ocrSearch, startOcrSearch } from './search.svelte.js';
import OcrSettings from './OcrSettings.svelte';

vi.mock('#lib/i18n.js', () => import('#lib/test-support/i18n.js'));
vi.mock('#lib/settings/media-previews.svelte.js', () => ({
  mediaPreviewSettings: { shownIn: () => true },
}));

function pdf(text: string) {
  const commands = 'BT /F1 14 Tf 10 100 Td (' + text + ') Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + commands.length + ' >>\nstream\n' + commands + '\nendstream',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${String(index + 1)} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF`;
  return new TextEncoder().encode(body);
}

test('PDF text is preferred and only empty pages invoke local OCR', async () => {
  const signal = new AbortController().signal;
  const readImage = vi.fn((_blob: Blob) => Promise.resolve('Gate 7'));
  expect(await readDocument('pdf', pdf('Train 631'), signal, readImage)).toBe('Train 631');
  expect(readImage).not.toHaveBeenCalled();
  expect(await readDocument('pdf', pdf(''), signal, readImage)).toBe('Gate 7');
  expect(readImage).toHaveBeenCalledExactlyOnceWith(expect.any(Blob));
});

test('read only the main text in DOCX and ODT, ignoring unrelated archive members', async () => {
  const signal = new AbortController().signal;
  const archive = new Uint8Array(
    zipSync({
      'word/document.xml': strToU8(
        '<w:document xmlns:w="urn:doc"><w:p><w:t>Zob</w:t><w:t>el</w:t></w:p></w:document>'
      ),
      'content.xml': strToU8('<text:p xmlns:text="urn:odt">Zug 17</text:p>'),
      'other.xml': strToU8('do not index'),
    })
  );
  expect(await readDocument('docx', archive, signal)).toBe('Zobel');
  expect(await readDocument('odt', archive, signal)).toBe('Zug 17');
});

function fixture(files: string[], load: (source: string) => Promise<Uint8Array>) {
  const owner = '@ocr-' + crypto.randomUUID() + ':example.org';
  const remote = unpack(owner, null);
  const sealedData = vi.fn(() =>
    Promise.resolve({
      state: 'sealed',
      can_seal: true,
      content: snapshot(owner, remote).content,
    })
  );
  const setSealedData = vi
    .fn<(request: { event_type: string; content: unknown }) => Promise<void>>()
    .mockResolvedValue(undefined);
  const listeners = new Set<(event: { type: string; event_type: string }) => void>();
  const fetchMedia = vi.fn(load);
  const encryption = { account_data_key: true };
  const core = {
    session: { user_id: owner },
    encryption,
    subscribeEvents: (callback: (event: { type: string; event_type: string }) => void) => {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
    media: { fetchMedia },
    rpc: {
      account: { sealedData, setSealedData },
      rooms: {
        attachments: ({ kind }: { kind: string }) =>
          Promise.resolve({
            items: files
              .filter((id) => id.endsWith('.png') === (kind === 'media'))
              .map((id) => {
                const image = id.endsWith('.png');
                const document = id.endsWith('.pdf');
                return {
                  event_id: '$' + id,
                  gallery_index: null,
                  sender: owner,
                  timestamp: 10,
                  content: {
                    kind: image ? 'image' : 'file',
                    filename: image || document ? id : id + '.txt',
                    mime: image ? 'image/png' : document ? 'application/pdf' : 'text/plain',
                    size: 24,
                    spoiler: null,
                    source: 'mxc://home/' + id,
                  },
                };
              }),
            next_batch: null,
          }),
      },
    },
  } as unknown as CoreClient;
  const joined = [{ room_id: '!example', state: 'joined' } as RoomListItemView];
  const rooms = () => joined;
  return {
    owner,
    core,
    rooms,
    fetchMedia,
    remote,
    listeners,
    sealedData,
    setSealedData,
    encryption,
  };
}

test('index a document explicitly, reopen locally and respect account changes', async () => {
  const { owner, core, rooms, fetchMedia } = fixture(['booking'], () =>
    Promise.resolve(new TextEncoder().encode('My booking 449'))
  );
  let stop = startOcrSearch(core, owner, rooms);
  try {
    await page.viewport(340, 740);
    const screen = await render(OcrSettings);
    expect(ocr.enabled).toBe(false);
    await screen.getByRole('switch', { name: 'zobel.ocr.enable' }).click();
    await expect.poll(() => ocr.ready).toBe(true);
    expect(fetchMedia).not.toHaveBeenCalled();
    await screen.getByRole('button', { name: 'zobel.ocr.documentsOnly' }).click();
    await expect.poll(() => ocr.status).toBe('complete');
    expect(ocr.count).toBe(1);
    expect(ocr.sync).toBe(false);
    await expect.poll(() => document.documentElement.scrollWidth).toBeLessThanOrEqual(340);
    stop();
    stop = startOcrSearch(core, owner, rooms);
    await expect.poll(() => ocr.ready).toBe(true);
    expect(ocr.count).toBe(1);
    expect(fetchMedia).toHaveBeenCalledTimes(1);
    ocrSearch()?.clear();
    expect(ocr.count).toBe(0);
    stop();
    stop = startOcrSearch(core, owner, rooms);
    await expect.poll(() => ocr.ready).toBe(true);
    expect(ocr.count).toBe(0);
    stop();
    stop = startOcrSearch(core, owner + '-other', rooms);
    expect(ocr.enabled).toBe(false);
  } finally {
    stop();
    localStorage.removeItem('zobel.ocr:' + owner);
    await deleteDB('zobel-ocr-v1');
  }
});

test('a remote clear stops an active scan before it can restore cleared entries', async () => {
  let resolve!: (value: Uint8Array) => void;
  const loading = new Promise<Uint8Array>((done) => {
    resolve = done;
  });
  const { owner, core, rooms, remote, listeners, sealedData, setSealedData, fetchMedia } = fixture(
    ['first', 'second'],
    () => loading
  );
  const stop = startOcrSearch(core, owner, rooms);
  try {
    ocrSearch()?.update({ enabled: true, sync: true });
    await expect.poll(() => sealedData.mock.calls.length).toBe(1);
    const scan = ocrSearch()?.run();
    await expect.poll(() => fetchMedia.mock.calls.length).toBe(1);
    remote.clearedAt = Date.now();
    for (const receive of listeners)
      receive({ type: 'account_data_changed', event_type: OCR_EVENT });
    await expect.poll(() => ocr.status).toBe('paused');
    resolve(new TextEncoder().encode('stale'));
    await scan;
    expect(ocr.count).toBe(0);
    expect(fetchMedia).toHaveBeenCalledTimes(1);
    expect(setSealedData).not.toHaveBeenCalled();
  } finally {
    stop();
    localStorage.removeItem('zobel.ocr:' + owner);
    await deleteDB('zobel-ocr-v1');
  }
});

const API_KEY = 'test-key-not-for-sync';
const OCR_TEXT = 'Boarding at gate 9';
const SELECTED = 'ticket.pdf';
const PRIVATE = 'private-reservations-for-the-entire-family.pdf';
const files = [SELECTED, PRIVATE, 'photo.png', 'notes'];

function loadDocument(source: string) {
  if (source.endsWith('.pdf'))
    return Promise.resolve(pdf(source.endsWith(SELECTED) ? 'Train 631' : 'Private'));
  return Promise.resolve(new TextEncoder().encode('Local notes'));
}

// Exercise the actual catalogue, PDF worker, model integration and encrypted IndexedDB.
// Replace the provider at the fetch boundary. Never forward a test request to the network.
async function cloudFixture(load = loadDocument) {
  const account = fixture(files, load);
  const api = vi.fn<typeof fetch>(() =>
    Promise.resolve(
      Response.json({
        pages: [{ markdown: OCR_TEXT }],
      })
    )
  );
  vi.stubGlobal('fetch', api);
  const previous = localStorage.getItem('zobel.ai');
  updateAiSettings({ keys: {} });
  const stop = startOcrSearch(account.core, account.owner, account.rooms);
  onTestFinished(async () => {
    stop();
    vi.unstubAllGlobals();
    if (previous === null) localStorage.removeItem('zobel.ai');
    else localStorage.setItem('zobel.ai', previous);
    reloadAiSettings();
    localStorage.removeItem('zobel.ocr:' + account.owner);
    await deleteDB('zobel-ocr-v1');
  });
  const search = ocrSearch();
  if (!search) throw new Error('Missing OCR service');
  search.update({ enabled: true, model: 'mistral' });
  await expect.poll(() => ocr.ready).toBe(true);
  return { ...account, api, search };
}

async function reviewTicket(search: NonNullable<ReturnType<typeof ocrSearch>>) {
  const review = await search.reviewMistral();
  const ticket = review?.files.find((file) => file.filename === SELECTED);
  if (!review || !ticket) throw new Error('Missing ticket in consent review');
  return () => review.submit([ticket.key]);
}

test('the normal indexing action and a draft stay local even with Mistral selected and configured', async () => {
  const { search, fetchMedia, api, setSealedData } = await cloudFixture();
  updateAiSettings({ keys: { mistral: API_KEY } });
  const canvas = new OffscreenCanvas(2, 2);
  canvas.getContext('2d')?.fillRect(0, 0, 2, 2);
  const draft = await canvas.convertToBlob({ type: 'image/png' });
  const inspect = vi.fn(() => true);
  expect(await search.checkDraft([draft], new AbortController().signal, inspect, vi.fn())).toBe(
    false
  );
  expect(inspect).not.toHaveBeenCalled();
  expect(fetchMedia).not.toHaveBeenCalled();
  await search.run();
  expect(ocr.status).toBe('complete');
  expect(fetchMedia.mock.calls.map(([url]) => url)).toEqual([
    'mxc://home/' + SELECTED,
    'mxc://home/' + PRIVATE,
    'mxc://home/notes',
  ]);
  const entries = await search.search(
    (_rows, records) => [...records.index.values()],
    new AbortController().signal
  );
  expect(entries.map((entry) => [entry.model, entry.text])).toEqual([
    ['text', 'Train 631'],
    ['text', 'Private'],
    ['text', 'Local notes'],
  ]);
  expect(api).not.toHaveBeenCalled();
  expect(setSealedData).not.toHaveBeenCalled();
});

test('missing credentials, cancellation and switching models invalidate a previous Mistral approval', async () => {
  const { search, fetchMedia, api } = await cloudFixture();
  updateAiSettings({ keys: { mistral: API_KEY } });
  const missingKey = await reviewTicket(search);
  updateAiSettings({ keys: {} });
  await missingKey();
  expect(ocr.status).toBe('mistralAuth');
  updateAiSettings({ keys: { mistral: API_KEY } });
  await missingKey();
  const cancelled = await reviewTicket(search);
  search.pause();
  await cancelled();
  const switched = await reviewTicket(search);
  search.update({ model: 'fast' });
  search.update({ model: 'mistral' });
  await switched();
  expect(fetchMedia).not.toHaveBeenCalled();
  expect(api).not.toHaveBeenCalled();
  expect(ocr.count).toBe(0);
});

test.each(['pause', 'replace key', 'leave room', 'switch account'])(
  'during a download, %s prevents an upload even after approval',
  async (action) => {
    let finish!: (value: Uint8Array<ArrayBuffer>) => void;
    const pending = new Promise<Uint8Array<ArrayBuffer>>((resolve) => {
      finish = resolve;
    });
    const { core, search, fetchMedia, api, rooms } = await cloudFixture(() => pending);
    updateAiSettings({ keys: { mistral: API_KEY } });
    const send = await reviewTicket(search);
    const scan = send();
    await expect.poll(() => fetchMedia.mock.calls.length).toBe(1);
    if (action === 'pause') search.pause();
    else if (action === 'switch account')
      Object.assign(core, { session: { user_id: '@other:example.org' } });
    else if (action === 'leave room') rooms().splice(0);
    else updateAiSettings({ keys: { mistral: 'replacement' } });
    finish(pdf('Train 631'));
    await scan;
    await send();
    if (action === 'pause') expect(ocr.status).toBe('mistralPaused');
    if (action === 'replace key') expect(ocr.status).toBe('mistralAuth');
    expect(fetchMedia).toHaveBeenCalledOnce();
    expect(api).not.toHaveBeenCalled();
    expect(ocr.count).toBe(0);
  }
);

test('a fresh device can search an already synced Mistral result without a provider key or the original PDF', async () => {
  const { search, remote, fetchMedia, api, setSealedData } = await cloudFixture();
  const review = await search.reviewMistral();
  const ticket = review?.files.find((file) => file.filename === SELECTED);
  if (!ticket) throw new Error('Missing local attachment metadata');
  remote.index.set(ticket.key, {
    model: 'mistral',
    text: OCR_TEXT,
    time: ticket.time,
    at: Date.now(),
  });
  search.update({ sync: true });
  await expect.poll(() => ocr.count).toBe(1);
  const hits = await search.search(
    (rows, records) =>
      rows
        .filter((row) => records.index.get(row.key)?.text === OCR_TEXT)
        .map((row) => row.content.filename),
    new AbortController().signal
  );
  expect(hits).toEqual([SELECTED]);
  const next = await search.reviewMistral();
  expect(next?.files.map((file) => file.filename)).toEqual([PRIVATE, 'photo.png']);
  expect(fetchMedia).not.toHaveBeenCalled();
  expect(api).not.toHaveBeenCalled();
  expect(setSealedData).not.toHaveBeenCalled();
});

test('on a phone automatic OCR requires explicit permission for each chat and file type', async () => {
  await page.viewport(340, 740);
  const { search, rooms, fetchMedia, api, setSealedData } = await cloudFixture();
  const allowed = '!weekend-travel-planning-with-the-family:example.org';
  const first = rooms()[0];
  first.display_name = 'Travel';
  rooms().push({ ...first, room_id: allowed });
  const grants = () => search.automaticRooms().filter((room) => room.images || room.pdfs);
  const screen = await render(OcrSettings);
  const manage = screen.getByRole('button', { name: 'zobel.ocr.auto.manage' });
  await expect.element(manage).toHaveAttribute('aria-expanded', 'false');
  await manage.click();
  const filter = screen.getByLabelText('zobel.ocr.auto.filter');
  const images = screen.getByRole('checkbox', {
    name: 'zobel.ocr.auto.images · Travel · ' + allowed,
  });
  const pdfs = screen.getByRole('checkbox', { name: 'zobel.ocr.auto.pdfs · Travel · ' + allowed });
  const other = screen.getByRole('checkbox', {
    name: 'zobel.ocr.auto.images · Travel · ' + first.room_id,
  });
  const allow = screen.getByRole('button', { name: 'zobel.ocr.auto.allow' });
  await expect.element(images).toBeDisabled();
  await expect.element(pdfs).toBeDisabled();
  const key = screen.getByLabelText('zobel.ocr.key', { exact: true });
  await key.fill(API_KEY);
  await other.click();
  await expect.element(allow).toBeVisible();
  expect(grants()).toEqual([]);
  await filter.fill('weekend');
  await expect.element(other).not.toBeInTheDocument();
  await expect.element(allow).not.toBeInTheDocument();
  await images.click();
  await pdfs.click();
  await expect.element(screen.getByText('zobel.ocr.auto.warning')).toBeVisible();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(340);
  await screen.getByRole('button', { name: 'zobel.organizer.cancel' }).click();
  await expect.element(images).not.toBeChecked();
  await expect.element(pdfs).not.toBeChecked();
  expect(grants()).toEqual([]);
  await images.click();
  await allow.click();
  expect(grants()).toMatchObject([{ id: allowed, images: true, pdfs: false }]);
  await filter.fill('');
  await expect.element(other).not.toBeChecked();
  await expect.element(screen.getByRole('checkbox').first()).toBeChecked();
  await pdfs.click();
  expect(grants()).toMatchObject([{ id: allowed, images: true, pdfs: false }]);
  await allow.click();
  expect(grants()).toMatchObject([{ id: allowed, images: true, pdfs: true }]);
  await screen.getByRole('button', { name: 'zobel.ocr.auto.close' }).click();
  await manage.click();
  await images.click();
  expect(grants()).toMatchObject([{ id: allowed, images: false, pdfs: true }]);
  await key.fill('');
  await expect.element(images).toBeDisabled();
  await pdfs.click();
  expect(grants()).toEqual([]);
  expect(fetchMedia).not.toHaveBeenCalled();
  expect(api).not.toHaveBeenCalled();
  expect(setSealedData).not.toHaveBeenCalled();
});

test('on a phone only the explicitly selected PDF is sent, and only its result can be synced', async () => {
  await page.viewport(340, 740);
  const { owner, search, fetchMedia, api, setSealedData, sealedData, encryption } =
    await cloudFixture();
  search.update({ model: 'fast' });
  const screen = await render(OcrSettings);
  await screen.getByLabelText('zobel.ocr.model', { exact: true }).click();
  await page.getByText('zobel.ocr.mistral', { exact: true }).click();
  await expect.poll(() => ocr.model).toBe('mistral');
  const key = screen.getByLabelText('zobel.ocr.key', { exact: true });
  await expect.element(key).toHaveAttribute('type', 'password');
  const choose = screen.getByRole('button', { name: 'zobel.ocr.choose' });
  await choose.click();
  const ticket = screen.getByRole('checkbox', { name: SELECTED, exact: false });
  const other = screen.getByRole('checkbox', { name: PRIVATE, exact: false });
  const photo = screen.getByRole('checkbox', { name: 'photo.png', exact: false });
  for (const file of [ticket, other, photo]) {
    await expect.element(file).toBeVisible();
    await expect.element(file).not.toBeChecked();
  }
  await expect.element(screen.getByText('notes.txt')).not.toBeInTheDocument();
  await expect.element(screen.getByRole('button', { name: 'zobel.ocr.send:0' })).toBeDisabled();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(340);
  await ticket.click();
  const send = screen.getByRole('button', { name: 'zobel.ocr.send:1' });
  await expect.element(send).toBeDisabled();
  await key.fill(API_KEY);
  await expect.element(send).toBeEnabled();
  await screen.getByRole('button', { name: 'zobel.ocr.showSelected' }).click();
  await expect.element(other).not.toBeInTheDocument();
  await expect.element(ticket).toBeChecked();
  expect(fetchMedia).not.toHaveBeenCalled();
  expect(api).not.toHaveBeenCalled();
  await send.click();
  await expect.poll(() => ocr.status).toBe('complete');
  expect(fetchMedia).toHaveBeenCalledExactlyOnceWith('mxc://home/' + SELECTED, 0, 0, true);
  expect(api).toHaveBeenCalledOnce();
  const [endpoint, options] = api.mock.calls[0];
  expect(endpoint).toBe('https://api.mistral.ai/v1/ocr');
  expect(options?.method).toBe('POST');
  expect(new Headers(options?.headers).get('authorization')).toBe('Bearer ' + API_KEY);
  if (typeof options?.body !== 'string') throw new Error('Expected JSON');
  const body: unknown = JSON.parse(options.body);
  expect(body).toMatchObject({
    model: 'mistral-ocr-latest',
    document: {
      type: 'document_url',
      document_url: 'data:application/pdf;base64,' + btoa(String.fromCharCode(...pdf('Train 631'))),
    },
    pages: '0',
  });
  const result = await search.search(
    (rows, records) =>
      rows
        .filter((row) => records.index.get(row.key)?.text === OCR_TEXT)
        .map((row) => row.content.filename),
    new AbortController().signal
  );
  expect(result).toEqual([SELECTED]);
  await choose.click();
  await expect.element(other).toBeVisible();
  await expect.element(other).not.toBeChecked();
  await expect.element(ticket).not.toBeInTheDocument();
  expect(fetchMedia).toHaveBeenCalledOnce();
  expect(api).toHaveBeenCalledOnce();
  expect(ocr.sync).toBe(false);
  expect(sealedData).not.toHaveBeenCalled();
  expect(setSealedData).not.toHaveBeenCalled();

  const sync = screen.getByRole('switch', { name: 'zobel.ocr.sync', exact: true });
  encryption.account_data_key = false;
  await sync.click();
  await expect.poll(() => ocr.syncStatus).toBe('locked');
  expect(setSealedData).not.toHaveBeenCalled();
  await sync.click();
  encryption.account_data_key = true;
  await sync.click();
  await expect.poll(() => setSealedData.mock.calls.length).toBe(1);
  const [request] = setSealedData.mock.calls[0];
  expect(request.event_type).toBe(OCR_EVENT);
  const index = unpack(owner, request.content).index;
  expect(index.size).toBe(1);
  expect([...index.values()][0]).toMatchObject({ text: OCR_TEXT, model: 'mistral' });
  const wire = JSON.stringify(request.content);
  for (const excluded of [API_KEY, 'data:application/pdf', 'mxc://', SELECTED, PRIVATE])
    expect(wire).not.toContain(excluded);
  expect(api).toHaveBeenCalledOnce();
});

test('rate limiting stops a batch, and a previous selection cannot trigger a second charge', async () => {
  const { search, api, fetchMedia } = await cloudFixture();
  updateAiSettings({ keys: { mistral: API_KEY } });
  api.mockResolvedValueOnce(new Response(null, { status: 429 }));
  const review = await search.reviewMistral();
  if (!review) throw new Error('Missing consent review');
  const all = review.files.map((file) => file.key);
  await review.submit(all);
  expect(ocr.status).toBe('mistralRateLimited');
  await review.submit(all);
  expect(fetchMedia).toHaveBeenCalledOnce();
  expect(api).toHaveBeenCalledOnce();
  expect(ocr.count).toBe(0);
});

async function autoFixture(load = loadDocument) {
  const account = await cloudFixture(load);
  updateAiSettings({ keys: { mistral: API_KEY } });
  account.rooms().push({ room_id: '!other', state: 'joined' } as RoomListItemView);
  const original = account.core.rpc.rooms.attachments;
  const times = new Map<string, number>();
  const metadata = vi
    .spyOn(account.core.rpc.rooms, 'attachments')
    .mockImplementation(async (args) => {
      const page = await original(args);
      for (const item of page.items) {
        item.timestamp = times.get(item.content.kind === 'link' ? '' : item.content.filename) ?? 10;
      }
      return page;
    });
  const wake = () => {
    for (const receive of account.listeners) receive({ type: 'room_list_diff', event_type: '' });
  };
  return { ...account, times, metadata, wake };
}

test('automatic Mistral OCR is opt-in per chat and file type, and processes only new attachments', async () => {
  const { search, api, times, wake, metadata, fetchMedia, setSealedData } = await autoFixture();
  expect(search.automaticRooms().every((room) => !room.images && !room.pdfs)).toBe(true);
  expect(search.setAutomatic('!unknown', true, true)).toBe(false);
  expect(search.setAutomatic('!example', false, true)).toBe(true);
  const since = ocr.automatic[0].pdfs;
  times.set(SELECTED, since + 1);
  times.set(PRIVATE, since);
  times.set('notes.txt', since + 1);
  times.set('photo.png', since + 1);
  wake();
  wake();
  await expect.poll(() => ocr.count, { timeout: 6500 }).toBe(1);
  expect(
    metadata.mock.calls.every(([args]) => args.room_id === '!example' && args.kind === 'file')
  ).toBe(true);
  expect(fetchMedia).toHaveBeenCalledExactlyOnceWith('mxc://home/' + SELECTED, 0, 0, true);
  expect(api).toHaveBeenCalledOnce();
  expect(setSealedData).not.toHaveBeenCalled();
  search.update({ sync: true });
  await expect.poll(() => setSealedData.mock.calls.length).toBe(1);
  const sent = JSON.stringify(setSealedData.mock.calls[0][0]);
  expect(sent).toContain(OCR_TEXT);
  for (const secret of ['!example', API_KEY, 'automatic', SELECTED, 'mxc://'])
    expect(sent).not.toContain(secret);
  times.set(PRIVATE, Date.now());
  wake();
  await expect.poll(() => ocr.count, { timeout: 6500 }).toBe(2);
  expect(api).toHaveBeenCalledTimes(2);
  search.update({ model: 'classic' });
  search.update({ model: 'mistral' });
  expect(ocr.automatic).toEqual([]);
}, 15000);

test('revoking chat access during media loading prevents the automatic upload', async () => {
  let finish!: (value: Uint8Array<ArrayBuffer>) => void;
  const loading = new Promise<Uint8Array<ArrayBuffer>>((resolve) => {
    finish = resolve;
  });
  const { search, times, api, fetchMedia } = await autoFixture(() => loading);
  search.setAutomatic('!example', true, false);
  times.set('photo.png', ocr.automatic[0].images + 1);
  await expect.poll(() => fetchMedia.mock.calls.length, { timeout: 5500 }).toBe(1);
  expect(search.setAutomatic('!example', false, false)).toBe(true);
  finish(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]));
  await search.reviewMistral();
  expect(api).not.toHaveBeenCalled();
  expect(ocr.automatic).toEqual([]);
});

test('a lost automatic response is not billed again, even when processing resumes', async () => {
  const { search, api, times, metadata } = await autoFixture(() =>
    Promise.resolve(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]))
  );
  api.mockRejectedValueOnce(new TypeError('network'));
  search.setAutomatic('!example', true, false);
  times.set('photo.png', ocr.automatic[0].images + 1);
  await expect.poll(() => ocr.autoStatus, { timeout: 5500 }).toBe('network');
  expect(api).toHaveBeenCalledOnce();
  expect(JSON.stringify(api.mock.calls[0])).toContain('data:image/png;base64,');
  search.resumeAutomatic();
  await expect.poll(() => metadata.mock.calls.length, { timeout: 5500 }).toBe(2);
  await search.reviewMistral();
  expect(ocr.count).toBe(0);
  expect(api).toHaveBeenCalledOnce();
}, 13000);

test('automatic consent survives a restart and processes arrivals since activation only', async () => {
  const { search, api, times, core, owner, rooms } = await autoFixture();
  expect(search.setAutomatic('!example', false, true)).toBe(true);
  const since = ocr.automatic[0].pdfs;
  search.stop();
  times.set(SELECTED, since + 1);
  times.set(PRIVATE, since - 1);
  const stop = startOcrSearch(core, owner, rooms);
  try {
    await expect.poll(() => ocr.count, { timeout: 5500 }).toBe(1);
    expect(api).toHaveBeenCalledOnce();
    expect(ocr.automatic).toEqual([{ room: '!example', images: 0, pdfs: since }]);
    ocrSearch()?.update({ enabled: false });
    ocrSearch()?.update({ enabled: true });
    await expect.poll(() => ocr.ready).toBe(true);
    expect(ocr.automatic).toEqual([]);
  } finally {
    stop();
  }
});

test('missing keys and unavailable storage cannot silently authorize a chat', async () => {
  const { search, api } = await autoFixture();
  updateAiSettings({ keys: {} });
  expect(search.setAutomatic('!example', true, true)).toBe(false);
  updateAiSettings({ keys: { mistral: API_KEY } });
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw new DOMException('Full', 'QuotaExceededError');
  });
  try {
    expect(search.setAutomatic('!example', true, true)).toBe(false);
    expect(ocr.autoStatus).toBe('storage');
    expect(ocr.automatic).toEqual([]);
    expect(api).not.toHaveBeenCalled();
  } finally {
    write.mockRestore();
  }
});
