/**
 * Zobel: Whisper for the desktop app (docs/zobel.md, "AI"). The work is done by the native module
 * `zobel_ai.node` (crates/zobel-ai-node), built next to Sable's own by
 * scripts/zobel/desktop-build.mjs; this loads it and answers the page's requests, which
 * `zobel-ai-preload.ts` sends. Without the module (a development build that did not compile it)
 * the page offers no Whisper.
 */
import { app, ipcMain, type WebFrameMain } from 'electron';
import { createRequire } from 'node:module';
import { join } from 'node:path';

type IsAppFrame = (frame: WebFrameMain | null | undefined) => boolean;

interface ZobelAiModule {
  init(modelsDir: string): void;
  status(): string;
  progress(): string;
  downloadModel(id: string): Promise<void>;
  cancelDownload(id: string): void;
  deleteModel(id: string): void;
  transcribe(model: string, language: string | null, pcm: Buffer): Promise<string>;
  cancelTranscription(): void;
}

let module: ZobelAiModule | null | undefined;

/** The native module, loaded once; `null` when it is not there or does not load here. */
export function zobelAiModule(): ZobelAiModule | null {
  if (module !== undefined) return module;
  try {
    module = createRequire(join(__dirname, 'main.cjs'))(
      join(__dirname, 'zobel_ai.node')
    ) as ZobelAiModule;
    module.init(join(app.getPath('userData'), 'whisper-models'));
  } catch (error) {
    console.info('[zobel ai] no Whisper here', error instanceof Error ? error.message : error);
    module = null;
  }
  return module;
}

/** The argument that tells the page Whisper is there. */
export function zobelAiArguments(): string[] {
  return zobelAiModule() ? ['--zobel-whisper'] : [];
}

export function registerZobelAi(isAppFrame: IsAppFrame): void {
  const handle = <T>(
    channel: string,
    answer: (ai: ZobelAiModule, ...args: never[]) => T | Promise<T>
  ): void => {
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      const ai = zobelAiModule();
      if (!isAppFrame(event.senderFrame) || !ai)
        throw new Error('{"code":"unsupported","message":"no whisper"}');
      return answer(ai, ...(args as never[]));
    });
  };
  handle('zobel-ai-status', (ai) => JSON.parse(ai.status()) as unknown);
  handle('zobel-ai-progress', (ai) => JSON.parse(ai.progress()) as unknown);
  handle('zobel-ai-download', (ai, id: string) => ai.downloadModel(String(id)));
  handle('zobel-ai-cancel-download', (ai, id: string) => {
    ai.cancelDownload(String(id));
  });
  handle('zobel-ai-delete', (ai, id: string) => {
    ai.deleteModel(String(id));
  });
  handle(
    'zobel-ai-transcribe',
    async (ai, model: string, language: string | null, pcm: Uint8Array) =>
      JSON.parse(
        await ai.transcribe(
          String(model),
          typeof language === 'string' ? language : null,
          Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)
        )
      ) as unknown
  );
  handle('zobel-ai-cancel-transcription', (ai) => {
    ai.cancelTranscription();
  });
}
