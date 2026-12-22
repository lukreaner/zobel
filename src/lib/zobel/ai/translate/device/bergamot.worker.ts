/**
 * Runs Bergamot, the translator of Firefox (marian compiled to WebAssembly), off the page. A
 * classic worker without imports, as its Emscripten glue is a script that expects a global
 * `Module`; the page says where glue and binary are. Nothing from a chat leaves this worker but
 * the translation. One job at a time.
 */

interface Memory {
  getByteArrayView(): Int8Array;
}
interface Deletable {
  delete(): void;
}
interface List<T> extends Deletable {
  push_back(value: T): void;
  size(): number;
  get(index: number): T;
}
interface Bergamot {
  asm: Record<string, (...args: unknown[]) => unknown>;
  AlignedMemory: new (size: number, alignment: number) => Memory;
  AlignedMemoryList: new () => List<Memory>;
  VectorString: new () => List<string>;
  VectorResponseOptions: new () => List<object>;
  BlockingService: new (options: { cacheSize: number }) => {
    translate(model: Deletable, input: List<string>, options: List<object>): List<Answer>;
    translateViaPivoting(
      first: Deletable,
      second: Deletable,
      input: List<string>,
      options: List<object>
    ): List<Answer>;
  };
  TranslationModel: new (
    config: string,
    model: Memory,
    shortlist: Memory,
    vocabs: List<Memory>,
    quality: null
  ) => Deletable;
}
interface Answer {
  getTranslatedText(): string;
}

/** The files of one direction, as `models.ts` keeps them. */
interface Files {
  model: ArrayBuffer;
  lex: ArrayBuffer;
  vocabs: ArrayBuffer[];
}
type Job =
  | { kind: 'start'; glue: string; wasm: ArrayBuffer }
  | { kind: 'model'; key: string; files: Files }
  | { kind: 'translate'; keys: string[]; text: string };

declare function importScripts(...urls: string[]): void;

/** The matrix kernels the binary imports, which it brings along itself under these names. */
const KERNELS: Record<string, string> = {
  int8_prepare_a: 'int8PrepareAFallback',
  int8_prepare_b: 'int8PrepareBFallback',
  int8_prepare_b_from_transposed: 'int8PrepareBFromTransposedFallback',
  int8_prepare_b_from_quantized_transposed: 'int8PrepareBFromQuantizedTransposedFallback',
  int8_prepare_bias: 'int8PrepareBiasFallback',
  int8_multiply_and_add_bias: 'int8MultiplyAndAddBiasFallback',
  int8_select_columns_of_b: 'int8SelectColumnsOfBFallback',
};

/** As in Firefox, with less room set aside: messages are short, and phones have less of it. */
const CONFIG = `beam-size: 1
normalize: 1.0
word-penalty: 0
cpu-threads: 0
gemm-precision: int8shiftAlphaAll
skip-cost: true
alignment: soft
quiet: true
quiet-translation: true
max-length-break: 128
mini-batch-words: 512
workspace: 32
max-length-factor: 2.0
`;

let bergamot: Bergamot;
let service: InstanceType<Bergamot['BlockingService']>;
const models = new Map<string, Deletable>();

function start(glue: string, wasm: ArrayBuffer): Promise<void> {
  return new Promise((resolve, reject) => {
    const scope = self as unknown as { Module: Record<string, unknown> };
    scope.Module = {
      instantiateWasm: (
        info: WebAssembly.Imports,
        accept: (instance: WebAssembly.Instance) => void
      ) => {
        const kernels = Object.fromEntries(
          Object.entries(KERNELS).map(([name, own]) => [
            name,
            (...args: unknown[]) => (scope.Module as unknown as Bergamot).asm[own](...args),
          ])
        );
        WebAssembly.instantiate(wasm, { ...info, wasm_gemm: kernels } as WebAssembly.Imports)
          .then(({ instance }) => {
            accept(instance);
          })
          .catch(reject);
        return {};
      },
      onRuntimeInitialized: () => {
        bergamot = scope.Module as unknown as Bergamot;
        service = new bergamot.BlockingService({ cacheSize: 0 });
        resolve();
      },
      onAbort: reject,
    };
    importScripts(glue);
  });
}

function aligned(bytes: ArrayBuffer, alignment: number): Memory {
  const memory = new bergamot.AlignedMemory(bytes.byteLength, alignment);
  memory.getByteArrayView().set(new Int8Array(bytes));
  return memory;
}

function load(key: string, files: Files): void {
  const vocabs = new bergamot.AlignedMemoryList();
  for (const vocab of files.vocabs) vocabs.push_back(aligned(vocab, 64));
  models.set(
    key,
    new bergamot.TranslationModel(
      CONFIG,
      aligned(files.model, 256),
      aligned(files.lex, 64),
      vocabs,
      null
    )
  );
}

function translate(keys: string[], text: string): string {
  const chain = keys.map((key) => {
    const model = models.get(key);
    if (!model) throw new Error(`Missing model ${key}`);
    return model;
  });
  const input = new bergamot.VectorString();
  const options = new bergamot.VectorResponseOptions();
  input.push_back(text);
  options.push_back({ alignment: false, html: false, qualityScores: false });
  try {
    const answers =
      chain.length > 1
        ? service.translateViaPivoting(chain[0], chain[1], input, options)
        : service.translate(chain[0], input, options);
    const translated = answers.get(0).getTranslatedText();
    answers.delete();
    return translated;
  } finally {
    input.delete();
    options.delete();
  }
}

self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    if (data.kind === 'start') await start(data.glue, data.wasm);
    else if (data.kind === 'model') load(data.key, data.files);
    const text = data.kind === 'translate' ? translate(data.keys, data.text) : null;
    self.postMessage({ text });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
