declare module 'tesseract.js-core/tesseract-core.js' {
  interface OcrEngine {
    Init(path: string, languages: string, mode: 0 | 1): number;
    SetPageSegMode(mode: number): void;
    SetImageFile(): number;
    GetUTF8Text(): string;
    Clear(): void;
  }
  export default function TesseractCore(options: {
    locateFile: () => string;
    TesseractProgress: (percent: number) => void;
    printErr: () => void;
  }): Promise<{
    FS: { writeFile(name: string, data: Uint8Array): void; unlink(name: string): void };
    TessBaseAPI: new () => OcrEngine;
  }>;
}
