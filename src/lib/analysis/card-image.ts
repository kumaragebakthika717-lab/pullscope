import { detectCardBadges, type CardOcrInput } from "./card-parse";

export type CardImportProgress = { phase: string; progress: number };

const TARGET_WIDTH = 1200;
const OCR_SCALE = 3;

const REGIONS = {
  header: { x0: 0.02, x1: 0.98, y0: 0.02, y1: 0.17 },
  left: { x0: 0.02, x1: 0.495, y0: 0.17, y1: 0.98 },
  right: { x0: 0.505, x1: 0.98, y0: 0.17, y1: 0.98 },
} as const;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file could not be opened as an image."));
    };
    image.src = url;
  });
}

function cropCanvas(source: HTMLCanvasElement, region: (typeof REGIONS)[keyof typeof REGIONS], scale: number) {
  const x = Math.round(region.x0 * source.width);
  const y = Math.round(region.y0 * source.height);
  const w = Math.round(region.x1 * source.width) - x;
  const h = Math.round(region.y1 * source.height) - y;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is unavailable in this browser.");
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(source, x, y, w, h, 0, 0, canvas.width, canvas.height);
  return { canvas, x, y, scale };
}

/**
 * OCR runs on the visitor's device. The first import downloads the Tesseract
 * engine + English model from a public CDN (~15 MB); the browser then caches
 * them, so later imports work offline.
 */
export async function analyzeCardImage(file: File, onProgress?: (event: CardImportProgress) => void): Promise<CardOcrInput> {
  const report = (phase: string, progress: number) => onProgress?.({ phase, progress: Math.min(1, Math.max(0, progress)) });

  report("Loading image", 0.02);
  const image = await loadImage(file);
  if (!image.naturalWidth || !image.naturalHeight) throw new Error("That image is empty.");

  const width = TARGET_WIDTH;
  const height = Math.max(1, Math.round((image.naturalHeight / image.naturalWidth) * width));
  const source = document.createElement("canvas");
  source.width = width;
  source.height = height;
  const sourceCtx = source.getContext("2d", { willReadFrequently: true });
  if (!sourceCtx) throw new Error("Canvas 2D is unavailable in this browser.");
  sourceCtx.drawImage(image, 0, 0, width, height);

  report("Finding verdict chips", 0.06);
  const badges = detectCardBadges(sourceCtx.getImageData(0, 0, width, height).data, width, height);

  let current = { label: "Starting OCR engine", from: 0.08, to: 0.3 };
  const logger = (message: { status: string; progress: number }) => {
    report(current.label, current.from + (current.to - current.from) * (Number(message.progress) || 0));
  };

  const { createWorker, PSM } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, { logger });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });

    const readRegion = async (region: (typeof REGIONS)[keyof typeof REGIONS], label: string, from: number, to: number) => {
      current = { label, from, to: to - 0.01 };
      const { canvas, x, y, scale } = cropCanvas(source, region, OCR_SCALE);
      const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true });
      const lines: CardOcrInput["left"]["lines"] = [];
      const words: CardOcrInput["header"]["words"] = [];
      for (const block of data.blocks ?? []) {
        for (const paragraph of block.paragraphs ?? []) {
          for (const line of paragraph.lines ?? []) {
            const box = {
              x0: line.bbox.x0 / scale + x,
              x1: line.bbox.x1 / scale + x,
              y0: line.bbox.y0 / scale + y,
              y1: line.bbox.y1 / scale + y,
            };
            lines.push({ text: line.text.trim(), ...box });
            for (const word of line.words ?? []) {
              words.push({
                text: word.text,
                x0: word.bbox.x0 / scale + x,
                x1: word.bbox.x1 / scale + x,
                y0: word.bbox.y0 / scale + y,
                y1: word.bbox.y1 / scale + y,
              });
            }
          }
        }
      }
      report(label, to);
      return { lines, words };
    };

    const header = await readRegion(REGIONS.header, "Reading match header", 0.3, 0.44);
    const left = await readRegion(REGIONS.left, "Reading left column", 0.44, 0.7);
    const right = await readRegion(REGIONS.right, "Reading right column", 0.7, 0.98);

    return {
      width,
      height,
      badges,
      header: { lines: header.lines, words: header.words },
      left: { lines: left.lines },
      right: { lines: right.lines },
    };
  } finally {
    await worker.terminate();
  }
}