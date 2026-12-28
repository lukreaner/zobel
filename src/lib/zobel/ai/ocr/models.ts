import { openDB } from 'idb';
import { downloadFiles, type Models } from '../vision/models';

// Both language files are needed. Never load an executable from a model host.
const base = 'https://raw.githubusercontent.com/tesseract-ocr/';
const trained = base + 'tessdata/ced78752cc61322fb554c280d13360b35b8684e4/';
const quick = base + 'tessdata_fast/87416418657359cb625c412a48b6e1d6d41c29bd/';
const accurate = base + 'tessdata_best/e12c65a915945e4c28e237a9b52bc4a8f39a0cec/';

const files = {
  classic: [
    [
      trained + 'deu.traineddata',
      15437534,
      '896b3b4956503ab9daa10285db330881b2d74b70d889b79262cc534b9ec699a4',
    ],
    [
      trained + 'eng.traineddata',
      23466654,
      'daa0c97d651c19fba3b25e81317cd697e9908c8208090c94c3905381c23fc047',
    ],
  ],
  fast: [
    [
      quick + 'deu.traineddata',
      1525436,
      '19d219bbb6672c869d20a9636c6816a81eb9a71796cb93ebe0cb1530e2cdb22d',
    ],
    [
      quick + 'eng.traineddata',
      4113088,
      '7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2',
    ],
  ],
  best: [
    [
      accurate + 'deu.traineddata',
      8628461,
      '8407331d6aa0229dc927685c01a7938fc5a641d1a9524f74838cdac599f0d06e',
    ],
    [
      accurate + 'eng.traineddata',
      15400601,
      '8280aed0782fe27257a68ea10fe7ef324ca0f8d85bd2fd145d1c2b560bcb66ba',
    ],
  ],
} as const;

const localModels = ['fast', 'best', 'classic'] as const;
export type LocalModel = (typeof localModels)[number];
export const models = [...localModels, 'mistral'] as const;
export type Model = (typeof models)[number];

function storage() {
  return openDB<Models>('zobel-ocr-models', 1, {
    upgrade(db) {
      db.createObjectStore('files');
    },
  });
}

export async function installedModels() {
  const db = await storage();
  try {
    const keys = await db.getAllKeys('files');
    return localModels.filter((model) => files[model].every((part) => keys.includes(part[2])));
  } finally {
    db.close();
  }
}

export async function install(
  model: LocalModel,
  signal: AbortSignal,
  progress: (percent: number) => void
) {
  const db = await storage();
  try {
    await downloadFiles(db, files[model], signal, progress);
  } finally {
    db.close();
  }
}

export async function removeModels() {
  const db = await storage();
  try {
    await db.clear('files');
  } finally {
    db.close();
  }
}

export async function languageFiles(model: LocalModel) {
  const db = await storage();
  try {
    return await Promise.all(
      files[model].map(async ([, , digest], i) => {
        const file = await db.get('files', digest);
        if (!file) throw new Error('Missing language file');
        return {
          name: i === 0 ? 'deu.traineddata' : 'eng.traineddata',
          bytes: new Uint8Array(await file.arrayBuffer()),
        };
      })
    );
  } finally {
    db.close();
  }
}
