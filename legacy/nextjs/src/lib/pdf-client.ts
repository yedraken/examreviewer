'use client';

import type { PDFDocumentProxy } from 'pdfjs-dist';

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

function getPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist').then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

export async function loadPdf(file: File): Promise<PDFDocumentProxy> {
  const pdfjs = await getPdfjs();
  return pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
}

export async function renderPage(doc: PDFDocumentProxy, pageNumber: number, scale: number): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // `canvas` is required by newer pdf.js, `canvasContext` by older; pass both.
  await page.render({ canvas, canvasContext: ctx, viewport } as any).promise;
  return canvas;
}

export type Box = { page: number; box_2d: [number, number, number, number] };

/**
 * Crop each box (normalized 0-1000, [ymin, xmin, ymax, xmax]) from its page canvas,
 * pad it slightly, and stack the crops vertically into one PNG.
 */
export function cropBoxes(pages: Map<number, HTMLCanvasElement>, boxes: Box[], padFraction = 0.015): string {
  const crops = boxes.map(({ page, box_2d: [ymin, xmin, ymax, xmax] }) => {
    const c = pages.get(page)!;
    const padX = c.width * padFraction;
    const padY = c.height * padFraction;
    const x = Math.max(0, (xmin / 1000) * c.width - padX);
    const y = Math.max(0, (ymin / 1000) * c.height - padY);
    const w = Math.min(c.width - x, ((xmax - xmin) / 1000) * c.width + 2 * padX);
    const h = Math.min(c.height - y, ((ymax - ymin) / 1000) * c.height + 2 * padY);
    return { c, x, y, w, h };
  });
  const out = document.createElement('canvas');
  out.width = Math.ceil(Math.max(...crops.map((k) => k.w)));
  out.height = Math.ceil(crops.reduce((s, k) => s + k.h, 0));
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out.width, out.height);
  let dy = 0;
  for (const k of crops) {
    ctx.drawImage(k.c, k.x, k.y, k.w, k.h, 0, dy, k.w, k.h);
    dy += k.h;
  }
  return out.toDataURL('image/png');
}
