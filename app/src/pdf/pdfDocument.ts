import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export interface LoadedPlan {
  doc: PDFDocumentProxy;
  /** Stable id used to key persisted per-page state (scale calibration). */
  fingerprint: string;
  name: string;
  numPages: number;
}

export async function loadPlan(name: string, data: ArrayBuffer): Promise<LoadedPlan> {
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;
  const fingerprints = (doc as { fingerprints?: string[] | null }).fingerprints;
  const fingerprint =
    fingerprints && fingerprints.length > 0
      ? fingerprints[0]
      : `${name}:${data.byteLength}`;
  return { doc, fingerprint, name, numPages: doc.numPages };
}

export async function loadPlanFile(file: File): Promise<LoadedPlan> {
  return loadPlan(file.name, await file.arrayBuffer());
}

/** In plain words, why a plan wouldn't open. */
export function whyNotOpened(err: unknown): string {
  const name = (err as Error | null)?.name;
  if (name === 'PasswordException') return 'That PDF is locked with a password. Ask for an unlocked copy, or print it to a new PDF from your PDF reader.';
  if (name === 'InvalidPDFException') return 'That file is damaged, or didn’t download all the way. Get it again and try once more.';
  return 'That file wouldn’t open. Make sure it’s a PDF and try again.';
}

export async function destroyPlan(plan: LoadedPlan): Promise<void> {
  await plan.doc.destroy();
}
